import { ConnectionStatus } from '../connection/ConnectionStatus.js';
import { TokenManager } from './TokenManager.js';
import { RefreshManager } from './RefreshManager.js';
import { SSOManager } from './SSOManager.js';
import { APIError } from '../errors/APIError.js';
import {
  assertAccount, captureIdentity, compareRenewal, holdAccount, isHeld, releaseAccount, replaceToken,
  whoseAccount, whoseToken
} from './requestIdentity.js';
import * as diag from '../diagnostics.js';

// `/auth/me` 404 details that mean the identity itself is gone (smart-memory-service
// routes/auth.py get_me: user, tenant or org default team missing). Any other 404
// (a missing route behind a proxy) is not treated as a sign-out.
const IDENTITY_GONE_404 = new Set(['User not found', 'Tenant not found', 'Default team not found']);
const SESSION_CHECK_TIMEOUT_MS = 10000;

export class AuthCore {
  constructor(config) {
    this.sessionRevision = 0;
    // Bumped on every successful refresh so a session check started before it is discarded.
    this.tokenEpoch = 0;
    this.config = config;
    this.connection = new ConnectionStatus();
    this.mode = config.mode;
    // apiBaseUrl may be a string or a zero-arg function returning the current
    // base. The function form lets apps whose base is resolved at runtime
    // (e.g. admin's app-config apiBase, set after module load) keep every
    // consumer — refresh, logout, trust checks — on the live value.
    this._apiBaseUrl = config.apiBaseUrl;
    this.endpoints = config.endpoints || {};
    this.listeners = new Set();
    this.useCookieAuth = config.useCookieAuth ?? (this.mode === 'sso');

    // API key mode: simple static auth, no token management
    this.apiKey = diag.remember(config.apiKey) || null;
    if (this.apiKey) {
      this.mode = 'apiKey';
    }

    // BUG-SDK-JS-WORKSPACE-SHARED-STORAGE-1: an API-key client keeps nothing in shared storage unless asked to.
    this.tokenManager = new TokenManager({
      storage: config.storage || (this.apiKey ? 'memory' : 'localStorage'),
      keys: config.tokenKeys,
      persistWorkspace: config.persistWorkspace
    });
    this.tokenManager._readOnly = () => !!isHeld(this);

    // Only set up refresh manager for non-apiKey modes
    if (this.mode !== 'apiKey') {
      this.refreshManager = new RefreshManager({
        // Forward the raw config so a function form keeps resolving per refresh.
        apiBaseUrl: config.apiBaseUrl,
        refreshEndpoint: this.endpoints.refresh || '/auth/refresh',
        tokenManager: this.tokenManager,
        useCookieAuth: this.useCookieAuth,
        getRequestOptions: options => this.getRequestOptions(options),
        fetchFn: config.fetchFn,
        connection: this.connection,
        getSessionKey: () => JSON.stringify([this.sessionRevision, this.currentToken, this.tokenManager.getWorkspaceId()]),
        captureSender: () => captureIdentity(this),
        compareToken: (token, sender) => compareRenewal(this, token, sender),
        onAccountChanged: () => this._settleAccount(),
        onTokenRefreshed: (token) => {
          this.tokenEpoch++;
          replaceToken(this, token);
          this.notifyListeners();
          config.onTokenRefresh?.(token);
        },
        // A rejected refresh alone does not end the session: /auth/me decides.
        onRefreshFailed: () => this.clearIfSessionLost()
      });
    } else {
      this.refreshManager = null;
    }

    if (this.mode === 'sso') {
      this.ssoManager = new SSOManager({
        webAppUrl: config.webAppUrl,
        allowedHosts: config.allowedRedirectHosts || [],
        tokenManager: this.tokenManager
      });
    }

    // For API key mode, token is the API key itself
    if (this.mode === 'apiKey') {
      this.currentUser = null;
      this.currentToken = this.apiKey;
    } else {
      this.currentUser = this.tokenManager.getUser();
      this.currentToken = this.tokenManager.getAccessToken();
    }
  }

  /**
   * Current API base URL. When constructed with a function it is invoked on
   * every access so runtime-resolved bases stay live for the session.
   * @returns {string}
   */
  get apiBaseUrl() {
    return typeof this._apiBaseUrl === 'function' ? this._apiBaseUrl() : this._apiBaseUrl;
  }

  isAuthenticated() {
    return !!this.currentToken || (this.useCookieAuth && !!this.currentUser);
  }

  getCurrentUser() {
    return this.currentUser;
  }

  getCurrentToken() {
    return this.currentToken;
  }

  getTenantId() {
    return this.tokenManager.getTenantId();
  }

  hasRole(role) {
    return this.currentUser?.roles?.includes(role) || false;
  }

  getAuthHeaders(extraHeaders = {}) {
    return this._authHeadersFor(this.currentToken, extraHeaders);
  }

  _authHeadersFor(token, extraHeaders = {}) {
    const headers = typeof extraHeaders?.entries === 'function' || Array.isArray(extraHeaders)
      ? Object.fromEntries(new Headers(extraHeaders)) : { ...extraHeaders };
    const workspaceId = this.tokenManager.getWorkspaceId();
    let explicitWorkspace = false;
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === 'authorization') delete headers[key];
      // An explicit X-Workspace-Id names the workspace of this one call and is sent unchanged
      // (BUG-SDK-JS-WORKSPACE-SHARED-STORAGE-1); the client's active workspace fills it only when absent.
      else if (key.toLowerCase() === 'x-workspace-id' && headers[key]) explicitWorkspace = true;
    }

    if (token) {
      diag.remember(token);
      headers['Authorization'] = token.startsWith('Bearer ')
        ? token
        : `Bearer ${token}`;
    }

    if (workspaceId && !explicitWorkspace) {
      headers['X-Workspace-Id'] = workspaceId;
    }

    return headers;
  }

  getRequestOptions(extra = {}) {
    if (!this.useCookieAuth) return { ...extra };
    const headers = typeof extra.headers?.entries === 'function' || Array.isArray(extra.headers)
      ? Object.fromEntries(new Headers(extra.headers)) : { ...extra.headers };
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes((extra.method || 'GET').toUpperCase()) && typeof document !== 'undefined') {
      const cookie = document.cookie.split(/;\s*/).find(value => value.startsWith('sm_csrf='));
      if (cookie) {
        for (const key of Object.keys(headers)) {
          if (key.toLowerCase() === 'x-csrf-token') delete headers[key];
        }
        headers['x-csrf-token'] = decodeURIComponent(cookie.slice(8));
      }
    }
    return { credentials: 'include', ...extra, headers };
  }

  /**
   * Make the stored workspace preference (`persistWorkspace: true`) active, but only after this credential is
   * checked there: `GET /memory/workspaces/{id}` sent for that workspace must answer 2xx. A 401, 403 or 404 drops
   * the preference with a warning; a network error or 5xx keeps it stored and leaves the active workspace as it is.
   * An answer that arrives after a sign-out, a credential change or any workspace pick or clear on this client is
   * dropped unused (fix r1: a session and selection revision, never value equality).
   * @returns {Promise<string | null>} the workspace made active, or null
   */
  async restoreWorkspacePreference() {
    const preference = this.tokenManager.getWorkspacePreference();
    if (!preference) return null;
    const credential = this._credentialSnapshot();
    const selection = this.tokenManager.getWorkspaceRevision();
    let response;
    try {
      assertAccount(this);
      const headers = { ...this.getAuthHeaders(), 'X-Workspace-Id': preference };
      response = await diag.guard(() => (this.config.fetchFn || globalThis.fetch.bind(globalThis))(
        `${this.apiBaseUrl}/memory/workspaces/${encodeURIComponent(preference)}`,
        this.getRequestOptions({ method: 'GET', headers })
      ));
    } catch (error) {
      diag.warn('[auth] Workspace preference not checked (request failed); it stays stored and is not used', error);
      return null;
    }
    if (this._credentialSnapshot() !== credential || this.tokenManager.getWorkspaceRevision() !== selection) {
      diag.warn('[auth] Workspace preference check superseded (sign-out, credential or workspace change); not applied');
      return null;
    }
    if (response.ok) {
      this.tokenManager.setWorkspaceId(preference);
      this.notifyListeners();
      return preference;
    }
    if ([401, 403, 404].includes(response.status)) {
      diag.warn(`[auth] Stored workspace preference refused for this credential (HTTP ${response.status}); dropped`);
      this.tokenManager.clearWorkspacePreference();
    } else {
      diag.warn(`[auth] Workspace preference not checked (HTTP ${response.status}); it stays stored and is not used`);
    }
    return null;
  }

  addListener(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notifyListeners() {
    if (this.isAuthenticated()) this.connection.authenticated();
    const state = {
      isAuthenticated: this.isAuthenticated(),
      user: this.currentUser,
      token: this.currentToken,
      tenantId: this.tokenManager.getTenantId(),
      workspaceId: this.tokenManager.getWorkspaceId()
    };

    this.listeners.forEach(listener => {
      try {
        listener(state);
      } catch (e) {
        diag.error('Auth listener error', e);
      }
    });
  }

  getLoginUrl(currentUrl) {
    if (this.mode !== 'sso') {
      throw new Error('getLoginUrl() only available in sso mode');
    }
    return this.ssoManager.getLoginUrl(currentUrl);
  }

  /** `reason: 'user'` marks an intentional sign-out (logout, account switch); default 'expired'. */
  clearLocalAuth(options = {}) {
    this.#logoutRetry = null;
    this.#refusedBearer = null;
    this.sessionRevision++;
    this.connection.signedOut({ reason: options.reason });
    // API key mode: just clear the key
    if (this.mode === 'apiKey') {
      this.apiKey = null;
      this.currentToken = null;
      this.notifyListeners();
      return;
    }
    const held = isHeld(this);
    if (held) this.tokenManager._clearOwn(this._ownership());
    else this.tokenManager.clearAll();
    this.currentUser = null;
    this.currentToken = null;
    if (held) holdAccount(this); // goes on for the signed-out page, until someone signs in here
    this.notifyListeners();
  }

  /** Which stored entries are this page's person's (storage is shared between tabs), for `TokenManager`. */
  _ownership() {
    const nobody = !this.currentUser && !this.currentToken; // cleared before: whatever is stored now is someone else's
    return {
      user: user => !nobody && whoseAccount(this, { user: user.id, tenant: user.tenant_id }) !== 'other',
      token: token => {
        if (nobody) return false;
        if (token === this.currentToken) return true;
        return { own: true, other: false, unknown: null }[whoseToken(this, token)];
      },
    };
  }

  /**
   * A renewal turned out to be another person's or tenant's (BUG-SDK-REFRESH-INSTALLS-OTHER-USER-1). Nothing is sent
   * from here on until the server said who is signed in: still this person, then the page goes on. Anything else, no
   * answer included, ends signed out in this page only.
   */
  async _settleAccount() {
    const hold = holdAccount(this);
    // Not `clearIfSessionLost()`: a check that is already under way may have been answered before the change.
    const confirmed = await this._probeSession(this._sessionSnapshot());
    if (isHeld(this) !== hold) return; // signed out by the check, or signed in anew meanwhile
    if (confirmed) releaseAccount(this);
    else this._signOutChangedAccount();
  }

  /** The `sessionRevision` right after this page was signed out because the session is another person's. */
  #changedRevision = null;

  _signOutChangedAccount() {
    if (this.currentUser && !isHeld(this)) holdAccount(this);
    this.clearLocalAuth({ reason: 'user' });
    this.#changedRevision = this.sessionRevision;
  }

  /**
   * Clear local identity only when the server does not confirm it: the refresh
   * was refused AND `/auth/me` answers 401/403, a documented identity-gone 404,
   * or a 2xx for a different user or tenant (org). Only the same user in the
   * same tenant keeps its identity (a stale bearer is dropped). A transient
   * `/auth/me` failure (network, timeout, 429, 5xx) keeps it too. One check runs
   * per session snapshot, bounded by `config.sessionCheckTimeoutMs` (10 s).
   */
  clearIfSessionLost() {
    if (this.mode === 'apiKey') { this.clearLocalAuth(); return Promise.resolve(); }
    const key = this._sessionSnapshot();
    let entry = this._sessionProbe;
    if (entry?.key !== key) {
      entry = { key };
      entry.promise = this._probeSession(key).finally(() => { if (this._sessionProbe === entry) this._sessionProbe = null; });
      this._sessionProbe = entry;
    }
    return entry.promise;
  }

  /** Everything a session check result depends on; any change supersedes it. */
  _sessionSnapshot() {
    return JSON.stringify([this._credentialSnapshot(), this.tokenManager.getWorkspaceId()]);
  }

  /** The session and credential an async check was sent with (in memory only, never logged). */
  _credentialSnapshot() {
    return JSON.stringify([this.sessionRevision, this.tokenEpoch, this.currentToken, this.apiKey,
      this.currentUser?.id ?? null, this.tokenManager.getTenantId()]);
  }

  /**
   * Same principal and same tenant (org) as the cached identity (a binding must exist). The workspace
   * is the user's own pick and is deliberately not compared with the server's
   * default workspace. No cached user means nothing to bind: not the same.
   */
  _isSameIdentity(me) {
    const user = this.currentUser;
    if (user?.id == null || me?.id == null || String(me.id) !== String(user.id)) return false;
    const tenants = [user.tenant_id, this.tokenManager.getTenantId()].filter(t => t != null && t !== '');
    // No tenant binding at all cannot vouch for the server's tenant (an empty list would pass every()).
    if (me.tenant_id == null || tenants.length === 0) return false;
    return tenants.every(tenant => String(me.tenant_id) === String(tenant));
  }

  /** Ask `/auth/me` who is signed in; a cookie client asks with the cookies alone. Rejects when there is no answer. */
  async _fetchMe() {
    const controller = new AbortController();
    const timeoutMs = this.config.sessionCheckTimeoutMs ?? SESSION_CHECK_TIMEOUT_MS;
    const check = (async () => {
      const response = await diag.guard(() => (this.config.fetchFn || globalThis.fetch.bind(globalThis))(
        `${this.apiBaseUrl}/auth/me`,
        this.getRequestOptions({ method: 'GET', headers: this.useCookieAuth ? {} : this.getAuthHeaders(), signal: controller.signal })
      ));
      const body = response?.ok || response?.status === 404 ? await diag.guard(() => response.json()).catch(() => null) : null;
      return { response, body };
    })();
    check.catch(() => {});
    let timer;
    try {
      return await Promise.race([check, new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new DOMException('Session check timed out', 'TimeoutError'));
        }, timeoutMs);
      })]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** @returns {Promise<boolean>} true only when the server confirmed the same person in the same tenant */
  async _probeSession(key) {
    let result;
    try {
      result = await this._fetchMe();
    } catch (error) {
      diag.warn('[auth] Session check failed; keeping local identity', error);
      return false;
    }
    // Superseded by a refresh, bootstrap, logout or tenant/workspace change meanwhile.
    if (this._sessionSnapshot() !== key) return false;
    const { response, body } = result;
    const status = response?.status;
    if (status === 401 || status === 403 || (status === 404 && IDENTITY_GONE_404.has(body?.detail))) {
      this.clearLocalAuth();
      return false;
    }
    if (!response?.ok) return false;
    if (!this._isSameIdentity(body)) {
      // Another principal or org now owns the session: never carry the old
      // user, roles, tenant, workspace or refresh token over to it.
      diag.warn('[auth] Session belongs to a different user or tenant; signing out');
      this._signOutChangedAccount();
      return false;
    }
    if (this.useCookieAuth && this.currentToken) {
      // The cookie session is valid: stop sending the rejected bearer.
      this.tokenManager.setAccessToken(null);
      replaceToken(this, null);
      this.notifyListeners();
    }
    return true;
  }

  /**
   * Sign out. The server session is revoked first, and local identity is cleared only once the server accepted the
   * logout or refused every credential this client holds (nothing left to revoke).
   *
   * Rejects with an `APIError` (`detail: 'logout_failed'`, `status` 0 for a transport loss) when the server refused
   * the logout or could not be reached: the session may still be live, so the app must not show "signed out". Call
   * `logout()` again to retry. `clearLocalAuth({ reason: 'user' })` forgets the session on this device only.
   *
   * The endpoint is `endpoints.logout`, by default `/auth/logout` for cookie sessions. A bearer client that names no
   * endpoint, or `logout: null`, signs out locally only, with a warning.
   *
   * It never ends the session of another person who signed in in another tab once this page knows of them: then it
   * revokes only what this page itself still holds, without the cookies, signs out here and resolves. When the page's
   * own bearer was refused and the server does not say whose cookies are left, it rejects.
   *
   * It also rejects while such a page holds a token whose owner cannot be told (an unreadable one, or one without a
   * tenant): it may be this person's and live. Nothing is sent and the page keeps it, so calling again does not help.
   * `clearLocalAuth({ reason: 'user' })` is the way out; that token then stays valid on the server until it expires.
   * @returns {Promise<void>}
   */
  async logout() {
    // API key mode: just clear the key
    if (this.mode !== 'apiKey') {
      const configured = this.endpoints.logout;
      const endpoint = configured === undefined && this.useCookieAuth ? '/auth/logout' : configured;
      if (endpoint) {
        const session = this._credentialSnapshot();
        const checkSession = () => {
          // Signed out meanwhile because the session is another person's: nothing of this page is left to protect.
          if (isHeld(this) && !this.isAuthenticated()) return;
          if (session !== this._credentialSnapshot()) throw this._logoutError('Session changed', 0);
        };
        if (isHeld(this)) await this._revokeOwnCredentials(endpoint, session, checkSession);
        else await this._revokeServerSession(endpoint, session, checkSession);
        checkSession();
        if (isHeld(this)) diag.warn('[auth] The session belongs to a different user or tenant; signed out in this page only');
      } else {
        diag.warn('[auth] No logout endpoint configured; signed out locally, the server session was not revoked');
      }
    }
    this.clearLocalAuth({ reason: 'user' });
  }

  /**
   * Resolves once no credential of this client can still authenticate; otherwise throws `logout_failed`. When the
   * cookies turn out to be another person's, that is held (`holdAccount`) and their session stays.
   */
  async _revokeServerSession(endpoint, session, checkSession) {
    // A failed revoke may have rotated a single-use refresh token. Keep it private to this session's retry.
    const retry = this.#retryOf(session);
    // 1. With everything this client holds. The service judges a bearer before any cookie.
    const bearer = retry?.accessToken ?? this.currentToken;
    const headers = this._authHeadersFor(bearer);
    if (await this._postLogout(endpoint, headers, retry?.credentials) !== 401) return;
    checkSession();
    this.#refusedBearer = bearer;
    // 2. A stale bearer hides a live cookie session: ask again with the cookies alone, if they are this person's.
    if (this.useCookieAuth && Object.keys(headers).length > 0) {
      const own = await this._cookiesAreOwn(checkSession);
      if (isHeld(this)) return this._revokeOwnCredentials(endpoint, session, checkSession);
      if (own && await this._postLogout(endpoint, {}) !== 401) return;
      checkSession();
    }
    // 3. An expired access credential can leave a live refresh credential behind: renew once, then revoke. The cookie
    // goes first; the stored token goes without the cookies, which may be someone else's by now.
    const stored = retry?.refreshToken ?? this.tokenManager.getRefreshToken();
    for (const credential of [...(this.useCookieAuth ? [null] : []), ...(stored ? [stored] : [])]) {
      if (isHeld(this)) return this._revokeOwnCredentials(endpoint, session, checkSession);
      const credentials = credential && this.useCookieAuth ? 'omit' : undefined;
      const renewed = await this._renewForLogout(credential, credentials);
      checkSession();
      if (renewed) return this._postRenewed(endpoint, session, renewed, isHeld(this) ? 'omit' : credentials);
    }
    // 4. Every credential was refused. Another tab may have rotated the cookies meanwhile, so they are tried once more
    // if they are this person's; a 401 here is the end state: nothing authenticates.
    if (this.useCookieAuth && !isHeld(this) && await this._cookiesAreOwn(checkSession) && !isHeld(this)) {
      await this._postLogout(endpoint, {});
    }
  }

  /**
   * The browser's session is another person's: revoke only what this page itself still holds, each credential alone
   * and without the cookies, so neither the request nor its answer touches theirs. A page without any sends nothing.
   * A token whose owner cannot be told is not sent, and may be this person's and live: throws `logout_failed`.
   */
  async _revokeOwnCredentials(endpoint, session, checkSession) {
    // Read before the first send: a session check still under way may clear this page meanwhile.
    const { access, refresh } = this._heldTokens(session);
    const known = tokens => tokens.every(token => whoseToken(this, token) === 'own');
    const refreshKnown = known(refresh); // judged now for the same reason
    const refuse = () => this._logoutError('this page holds a token whose owner is not known; clearLocalAuth() forgets it here', 0);
    if (!known(access)) throw refuse();
    for (const bearer of access) {
      // An accepted one revokes every refresh token of this person too.
      if (await this._postLogout(endpoint, this._authHeadersFor(bearer), 'omit') !== 401) return;
      checkSession();
    }
    if (!refreshKnown) throw refuse();
    for (const token of refresh) {
      const renewed = await this._renewForLogout(token, 'omit');
      checkSession();
      if (renewed) return this._postRenewed(endpoint, session, renewed, 'omit');
    }
  }

  /**
   * The tokens a held page still has: its own and the ones it would use itself, without those that name another person
   * and a bearer known to be dead. An unreadable one beside another person's user is not proven theirs.
   */
  _heldTokens(session) {
    if (!this.currentUser && !this.currentToken) return { access: [], refresh: [] }; // signed out: nothing stored is its own
    const retry = this.#retryOf(session);
    const stored = this.tokenManager._judgedEntries(this._ownership());
    const pick = (kind, renewed, shown, used) => {
      const own = stored.filter(entry => entry.kind === kind && entry.own !== false).map(({ value }) => value);
      return [...new Set(renewed ? [renewed] : [shown, used, ...own])]
        .filter(token => token && token !== this.#refusedBearer && whoseToken(this, token) !== 'other');
    };
    return {
      access: pick('access', retry?.accessToken, this.currentToken, this.tokenManager.getAccessToken()),
      refresh: pick('refresh', retry?.refreshToken, null, this.tokenManager.getRefreshToken()),
    };
  }

  /**
   * Are the cookies known to be this page's person's? False when nobody is signed in with them, and when they are
   * another person's, which is then held. Throws `logout_failed` when the server does not say.
   */
  async _cookiesAreOwn(checkSession) {
    let result;
    try {
      result = await this._fetchMe();
    } catch (error) {
      throw this._logoutError(diag.describe(error), 0);
    }
    checkSession();
    const { response, body } = result;
    if (response.status === 401) return false;
    const whose = response.ok ? whoseAccount(this, { user: body?.id, tenant: body?.tenant_id }) : 'unknown';
    if (whose === 'unknown') {
      throw this._logoutError(`HTTP ${response.status} when asked whose session is left`, response.ok ? 0 : response.status);
    }
    if (whose === 'other') holdAccount(this);
    return whose === 'own';
  }

  #retryOf(session) {
    return this.#logoutRetry?.session === session ? this.#logoutRetry : null;
  }

  async _postRenewed(endpoint, session, renewed, credentials) {
    this.#logoutRetry = { session, ...renewed, credentials };
    const status = await this._postLogout(endpoint, this._authHeadersFor(renewed.accessToken), credentials);
    if (status === 401) throw this._logoutError('HTTP 401', 401);
  }

  /** One logout POST: its 2xx or 401 status. Any other answer, or none, throws `logout_failed`. */
  async _postLogout(endpoint, headers, credentials) {
    let response;
    try {
      response = await diag.guard(() => (this.config.fetchFn || globalThis.fetch.bind(globalThis))(
        `${this.apiBaseUrl}${endpoint}`,
        this.getRequestOptions({ method: 'POST', headers, ...(credentials ? { credentials } : {}) })
      ));
    } catch (error) {
      throw this._logoutError(diag.describe(error), 0);
    }
    if (!response.ok && response.status !== 401) throw this._logoutError(`HTTP ${response.status}`, response.status);
    return response.status;
  }

  #logoutRetry = null;

  /** A bearer the logout endpoint answered with 401: dead, whoever it named. */
  #refusedBearer = null;

  /** The renewed tokens, or null when the credential is dead (401) or another person's (then held). */
  async _renewForLogout(credential, credentials) {
    try {
      return await this.refreshManager.refreshForLogout(credential, credentials);
    } catch (error) {
      if (error?.detail === 'account_changed') { holdAccount(this); return null; } // diag-door: sdk-made-only
      // Only a 401 proves the credential dead: a 403 can be a CSRF refusal, anything else is no answer.
      const status = error?.status ?? 0; // diag-door: sdk-made-only
      if (status !== 401) throw this._logoutError(diag.describe(error), status);
      return null;
    }
  }

  _logoutError(why, status) {
    diag.warn(`[auth] Logout failed (${why}); the session may still be live, local identity kept`);
    return new APIError(`Logout failed: ${why}`, status, 'logout_failed');
  }

  async refreshToken() {
    // API key mode doesn't need token refresh
    if (this.mode === 'apiKey') {
      return this.apiKey;
    }
    if (!this.refreshManager) {
      throw new Error('Token refresh not available in this mode');
    }
    assertAccount(this); // a page signed out for another person's session does not renew that session
    const token = await this.refreshManager.refresh();
    return token;
  }

  async bootstrapSession() {
    if (this.mode === 'apiKey' || !this.useCookieAuth) {
      return false;
    }
    // A sign-out while this runs wins: nothing answered for the old session is applied (fix r1, same class as M1).
    let revision = this.sessionRevision;
    try {
      const meUrl = `${this.apiBaseUrl}/auth/me`;
      let response = await fetch( // diag-door: throw-discarded
        meUrl,
        this.getRequestOptions({ method: 'GET', headers: this.getAuthHeaders() })
      );

      // If a stale bearer token is present, middleware may reject before cookie fallback.
      // Retry once with cookie-only auth (no Authorization/X-Workspace-Id headers).
      let usedCookieOnlyFallback = false;
      if (!response.ok && (this.currentToken || this.tokenManager.getWorkspaceId())) {
        response = await fetch( // diag-door: throw-discarded
          meUrl,
          this.getRequestOptions({ method: 'GET', headers: {} })
        );
        usedCookieOnlyFallback = response.ok;
      }

      // If still unauthorized, the sm_access_token cookie may have expired while
      // sm_refresh_token is still valid. Attempt one cookie-based refresh and retry.
      // RefreshManager with useCookieAuth sends an empty body with credentials:'include',
      // so the server reads sm_refresh_token from the cookie jar.
      if (!response.ok && response.status === 401 && this.refreshManager) {
        try {
          await this.refreshManager.refresh();
          response = await fetch( // diag-door: throw-discarded
            meUrl,
            this.getRequestOptions({ method: 'GET', headers: this.getAuthHeaders() })
          );
        } catch (error) {
          // Refresh failed (missing/invalid sm_refresh_token). Fall through to
          // return false below; onRefreshFailed has already cleared local state.
          // Another person's session: this page was signed out, so now take on whoever the cookies name, as a whole.
          if (error?.detail === 'account_changed' // diag-door: sdk-made-only
            && (this.sessionRevision === revision || this.sessionRevision === this.#changedRevision)) {
            revision = this.sessionRevision;
            response = await fetch(meUrl, this.getRequestOptions({ method: 'GET', headers: {} })); // diag-door: throw-discarded
          }
        }
      }

      if (!response.ok) return false;

      const user = await response.json(); // diag-door: throw-discarded
      if (this.sessionRevision !== revision) return false;
      this.currentUser = user;
      this.tokenManager.setUser(user);
      const defaultWorkspaceId = user?.default_workspace_id || user?.default_team_id || null;
      const workspaceId = defaultWorkspaceId || this.tokenManager.getWorkspaceId() || null;
      // A stored preference (persistWorkspace) is the user's pick: the account default is never made active or
      // published while it is checked, and a failed check leaves no active workspace (fix r1, review r1 M2).
      const preferencePending = !!this.tokenManager.getWorkspacePreference();
      if (workspaceId) {
        // The server default never overwrites the stored preference; restoreWorkspacePreference() checks that.
        this.tokenManager.setWorkspaceId(preferencePending ? null : workspaceId, { persist: false });
        this.tokenManager.setTenantId(user?.tenant_id || workspaceId);
      } else if (preferencePending) {
        this.tokenManager.setWorkspaceId(null, { persist: false });
      }

      if (usedCookieOnlyFallback) {
        // Prevent future requests from sending known-bad bearer/workspace headers.
        this.tokenManager.setAccessToken(null);
        replaceToken(this, null);
        if (defaultWorkspaceId && !preferencePending) {
          this.tokenManager.setWorkspaceId(defaultWorkspaceId, { persist: false });
        }
      }

      if (!preferencePending) {
        this.notifyListeners();
        return true;
      }
      const restored = await this.restoreWorkspacePreference();
      if (this.sessionRevision !== revision) return false;
      if (!restored) {
        diag.warn('[auth] Workspace preference not restored; no workspace is active until one is chosen');
        this.notifyListeners();
      }
      return true;
    } catch {
      return false;
    }
  }

  setTenantId(tenantId) {
    this.tokenManager.setTenantId(tenantId);
    this.notifyListeners();
  }
}
