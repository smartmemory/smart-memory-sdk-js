import * as diag from '../diagnostics.js';
import { accountChangedError } from './requestIdentity.js';

export class SessionRefreshError extends Error {
  constructor(message, status = 0, recoverable = true) {
    super(message);
    this.name = 'SessionRefreshError';
    this.status = status;
    this.recoverable = recoverable;
  }
}

export class RefreshManager {
  #refreshPromise = null;

  /**
   * @param {Object} options
   * @param {string | function(): string} options.apiBaseUrl - base URL, or a
   *   zero-arg resolver invoked per refresh (runtime-resolved bases)
   * @param {string} options.refreshEndpoint
   * @param {import('./TokenManager.js').TokenManager} options.tokenManager
   * @param {boolean} [options.useCookieAuth=false]
   * @param {function(string): void} options.onTokenRefreshed
   * @param {function(): void} options.onRefreshFailed
   * @param {function(): unknown} [options.captureSender] - who asks for the renewal
   * @param {function(string, unknown): string} [options.compareToken] - 'changed' when a token is another person's
   * @param {function(): Promise<void>} [options.onAccountChanged] - settles who is signed in, before the refresh rejects
   */
  constructor({ apiBaseUrl, refreshEndpoint, tokenManager, useCookieAuth = false, onTokenRefreshed, onRefreshFailed, getRequestOptions, fetchFn, connection, getSessionKey, captureSender, compareToken, onAccountChanged }) {
    // Whose token is it? Without these three (a bare RefreshManager) nothing is known about the person.
    this.captureSender = captureSender;
    this.compareToken = compareToken;
    this.onAccountChanged = onAccountChanged;
    this.getRequestOptions = getRequestOptions || (options => options);
    this.fetchFn = fetchFn;
    this.getSessionKey = getSessionKey;
    this.connection = connection;
    this.apiBaseUrl = apiBaseUrl;
    this.refreshEndpoint = refreshEndpoint;
    this.tokenManager = tokenManager;
    this.useCookieAuth = useCookieAuth;
    this.onTokenRefreshed = onTokenRefreshed;
    this.onRefreshFailed = onRefreshFailed;
  }

  async refresh() {
    if (this.#refreshPromise) {
      return this.#refreshPromise;
    }

    this.#refreshPromise = this.#doRefresh();
    try {
      return await this.#refreshPromise;
    } finally {
      this.#refreshPromise = null;
    }
  }

  // Never join an ordinary refresh: its callbacks can publish identity or clear it via /auth/me.
  // `credentials: 'omit'` renews with the token alone: the cookies are neither sent nor replaced by the answer.
  refreshForLogout(refreshToken, credentials) {
    return this.#doRefresh({ refreshToken, forLogout: true, credentials });
  }

  async #doRefresh({ refreshToken = this.tokenManager.getRefreshToken(), forLogout = false, credentials } = {}) {
    const sessionKey = this.getSessionKey?.();
    const checkSession = () => {
      if (this.getSessionKey?.() !== sessionKey) throw new DOMException('Session changed during refresh', 'AbortError');
    };
    const sender = this.captureSender?.();
    // BUG-SDK-REFRESH-INSTALLS-OTHER-USER-1: two tabs share the cookies and the stored refresh token, so either can
    // be another person's by now. Such a token is neither spent nor kept, and nobody hears of it.
    const isForeign = token => {
      const verdict = this.compareToken?.(token, sender);
      if (verdict === 'moved') throw new DOMException('Session changed during refresh', 'AbortError');
      return verdict === 'changed';
    };
    const refuse = async () => {
      diag.warn('[auth] The renewed session belongs to a different user or tenant; not used');
      if (!forLogout) {
        this.connection?.report('refresh', null);
        await this.onAccountChanged?.();
      }
      throw accountChangedError();
    };
    if (!refreshToken && !this.useCookieAuth) {
      diag.warn('[auth] No refresh token available; authentication required');
      if (!forLogout) await this.onRefreshFailed();
      throw new SessionRefreshError('No refresh token', 401, false);
    }

    diag.remember(refreshToken);
    if (refreshToken && isForeign(refreshToken)) {
      if (forLogout || !this.useCookieAuth) await refuse();
      // The cookie may still be this person's; the answer is checked as well.
      diag.warn('[auth] The stored refresh token belongs to a different user or tenant; using the cookie alone');
      refreshToken = null;
    }
    const body = refreshToken ? JSON.stringify({ refresh_token: refreshToken }) : JSON.stringify({});
    try {
      const apiBase = typeof this.apiBaseUrl === 'function' ? this.apiBaseUrl() : this.apiBaseUrl;
      const response = await diag.guard(() => (this.fetchFn || globalThis.fetch.bind(globalThis))(`${apiBase}${this.refreshEndpoint}`, this.getRequestOptions({
        ...(this.useCookieAuth ? { credentials: 'include' } : {}),
        ...(credentials ? { credentials } : {}),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body
      })));

      checkSession();
      if (!response.ok) {
        const definitive = response.status === 401 || response.status === 403;
        if (definitive && !forLogout) await this.onRefreshFailed();
        throw new SessionRefreshError(`Refresh failed: ${response.status}`, response.status, !definitive);
      }

      const data = await diag.guard(() => response.json());
      checkSession();
      if (typeof data.access_token !== 'string' || !data.access_token) throw new SessionRefreshError('Refresh response has no access token');
      diag.remember(data.access_token);
      diag.remember(data.refresh_token);
      if (isForeign(data.access_token)) await refuse();
      if (forLogout) {
        return { accessToken: data.access_token, refreshToken: data.refresh_token || refreshToken };
      }
      this.tokenManager.setAccessToken(data.access_token);
      if (data.refresh_token) {
        this.tokenManager.setRefreshToken(data.refresh_token);
      }

      this.onTokenRefreshed(data.access_token);
      this.connection?.report('refresh', null);
      return data.access_token;
    } catch (cause) {
      // Transport and body-reader throws were replaced at their call: only SDK-made errors reach here.
      if (cause?.name === 'AbortError') throw cause; // diag-door: sdk-made-only
      const error = cause instanceof SessionRefreshError ? cause : new SessionRefreshError(`Session refresh failed: ${diag.describe(cause)}`); // diag-door: sdk-made-only
      diag.warn('[auth] Session refresh failed', error);
      if (!forLogout && error.recoverable) this.connection?.report('refresh', diag.describe(error));
      throw error;
    }
  }
}
