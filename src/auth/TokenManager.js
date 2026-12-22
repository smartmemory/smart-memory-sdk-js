import * as diag from '../diagnostics.js';
const DEFAULT_KEYS = {
  access: 'smart_memory_auth_token',
  refresh: 'smart_memory_refresh_token',
  user: 'smart_memory_user',
  tenant: 'smart_memory_tenant_id',
  // Old shared key for the active workspace: no longer read or written, only removed on sign-out.
  workspace: 'smart_memory_workspace_id',
  // BUG-SDK-JS-WORKSPACE-SHARED-STORAGE-1: written only when a client opts in with `persistWorkspace`, and read back
  // only through `AuthCore.restoreWorkspacePreference()`, which checks the credential there first.
  workspacePreference: 'smart_memory_workspace_preference'
};

const LEGACY_KEYS = {
  access: ['access_token', 'sm_token'],
  refresh: ['refresh_token', 'sm_refresh_token'],
  user: ['sm_user'],
  tenant: ['tenant_id', 'workspace_id', 'sm_workspace_id'],
  workspace: ['smart_memory_team_id', 'team_id', 'sm_team_id']
};

export class TokenManager {
  /**
   * @param {Object} options
   * @param {'localStorage' | 'sessionStorage' | 'memory'} [options.storage='localStorage']
   * @param {Object} [options.keys] - Custom storage key names
   * @param {boolean} [options.persistWorkspace=false] - Keep the workspace picked last as a separately named
   *   preference in storage. The active workspace itself always lives in this instance only, so two clients (two
   *   tabs) never move each other (BUG-SDK-JS-WORKSPACE-SHARED-STORAGE-1).
   */
  constructor({ storage = 'localStorage', keys = {}, persistWorkspace = false } = {}) {
    this.storageType = storage;
    this.persistWorkspace = !!persistWorkspace && storage !== 'memory';
    this._workspace = null;
    // Bumped on every selection change (also back to the same value) and on clearAll, so an async check started
    // before a change can tell it was superseded (BUG-SDK-JS-WORKSPACE-SHARED-STORAGE-1 fix r1).
    this._workspaceRevision = 0;
    const workspaceKey = keys.workspace || keys.team || DEFAULT_KEYS.workspace;
    this.keys = { ...DEFAULT_KEYS, ...keys, workspace: workspaceKey };
    // Keep the custom-key alias observable for callers that inspect ``keys``.
    this.keys.team ??= workspaceKey;
    this.workspaceAliases = [
      ...LEGACY_KEYS.workspace,
      ...(keys.team && keys.team !== workspaceKey ? [keys.team] : [])
    ];
    this._memory = { access: null, refresh: null, user: null, tenant: null, workspace: null };
  }

  /** @returns {string | null} */
  getAccessToken() {
    if (this.storageType === 'memory') return diag.remember(this._memory.access);
    return diag.remember(this._getFromStorage(this.keys.access, LEGACY_KEYS.access));
  }

  setAccessToken(token) {
    diag.remember(token);
    if (this.storageType === 'memory') {
      this._memory.access = token;
      return;
    }
    this._setInStorage(this.keys.access, token);
  }

  /** @returns {string | null} */
  getRefreshToken() {
    if (this.storageType === 'memory') return diag.remember(this._memory.refresh);
    return diag.remember(this._getFromStorage(this.keys.refresh, LEGACY_KEYS.refresh));
  }

  setRefreshToken(token) {
    diag.remember(token);
    if (this.storageType === 'memory') {
      this._memory.refresh = token;
      return;
    }
    this._setInStorage(this.keys.refresh, token);
  }

  getUser() {
    if (this.storageType === 'memory') return this._memory.user;
    const raw = this._getFromStorage(this.keys.user, LEGACY_KEYS.user);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  setUser(user) {
    if (this.storageType === 'memory') {
      this._memory.user = user;
      return;
    }
    this._setInStorage(this.keys.user, user ? JSON.stringify(user) : null);
  }

  getTenantId() {
    if (this.storageType === 'memory') return this._memory.tenant;
    return this._normalizeId(this._getFromStorage(this.keys.tenant, LEGACY_KEYS.tenant));
  }

  setTenantId(tenantId) {
    const normalized = this._normalizeId(tenantId);
    if (this.storageType === 'memory') {
      this._memory.tenant = normalized;
      return;
    }
    this._setInStorage(this.keys.tenant, normalized);
  }

  /** The active workspace of this instance only; never read from shared storage. @returns {string | null} */
  getWorkspaceId() {
    return this._workspace;
  }

  /** Counts selection changes on this instance; equal values mean no pick or clear happened in between. */
  getWorkspaceRevision() {
    return this._workspaceRevision;
  }

  /**
   * @param {string | null | undefined} workspaceId Pass `null` to clear it.
   * @param {{ persist?: boolean }} [options] `persist: false` changes only this instance (a server default), not the
   *   stored preference. The preference is written only when the instance was built with `persistWorkspace`.
   */
  setWorkspaceId(workspaceId, { persist = true } = {}) {
    const normalized = this._normalizeId(workspaceId);
    this._workspace = normalized;
    this._workspaceRevision++;
    if (persist && this.persistWorkspace) this._setInStorage(this.keys.workspacePreference, normalized);
  }

  /** The stored preference, unchecked: never route by it before `AuthCore.restoreWorkspacePreference()`. */
  getWorkspacePreference() {
    if (!this.persistWorkspace) return null;
    return this._normalizeId(this._getFromStorage(this.keys.workspacePreference));
  }

  clearWorkspacePreference() {
    if (this.persistWorkspace) this._setInStorage(this.keys.workspacePreference, null);
  }

  /** @returns {string | null} */
  getTeamId() {
    return this.getWorkspaceId();
  }

  /** @param {string | null | undefined} teamId */
  setTeamId(teamId) {
    this.setWorkspaceId(teamId);
  }

  clearAll() {
    this._clearExcept(new Set());
  }

  /** Never touches a key in `keep`: removing it, even for a moment, would tell the other tabs of a sign-out. @private */
  _clearExcept(keep) {
    this._workspace = null;
    this._workspaceRevision++;
    if (this.storageType === 'memory') {
      this._memory = { access: null, refresh: null, user: null, tenant: null, workspace: null };
      return;
    }
    for (const key of Object.values(this.keys)) {
      if (keep.has(key)) continue;
      try {
        localStorage.removeItem(key);
        sessionStorage.removeItem(key);
      } catch { /* ignore */ }
    }
    for (const aliases of Object.values(LEGACY_KEYS)) {
      for (const alias of aliases) {
        if (keep.has(alias)) continue;
        try {
          localStorage.removeItem(alias);
          sessionStorage.removeItem(alias);
        } catch { /* ignore */ }
      }
    }
  }

  /**
   * `clearAll()` for a page whose browser session was taken over by another person: storage is shared between tabs, so
   * what that person stored stays. `isOwn` says whether a stored value is this page's.
   * @private
   */
  _clearOwn(isOwn) {
    if (this.storageType === 'memory') { this.clearAll(); return; }
    const user = this.getUser();
    const keepUser = user !== null && !isOwn.user(user);
    const keep = [
      [this.keys.access, this.getAccessToken(), token => !isOwn.token(token, keepUser)],
      [this.keys.refresh, this.getRefreshToken(), token => !isOwn.token(token, keepUser)],
      [this.keys.user, user, () => keepUser],
      [this.keys.tenant, this.getTenantId(), () => keepUser],
      [this.keys.workspacePreference, this.getWorkspacePreference(), () => keepUser],
    ].filter(([, value, wanted]) => value != null && wanted(value));
    this._clearExcept(new Set(keep.map(([key]) => key)));
  }

  getImpersonationState() {
    if (this.storageType === 'memory') return null;
    // Impersonation is tab-scoped in sessionStorage so it dies with the tab.
    const email = sessionStorage.getItem('sm_impersonate_email');
    if (!email) return null;
    return { email };
  }

  clearImpersonation() {
    if (this.storageType === 'memory') return;
    sessionStorage.removeItem('sm_impersonate_token');
    sessionStorage.removeItem('sm_impersonate_team');
    sessionStorage.removeItem('sm_impersonate_tenant');
    sessionStorage.removeItem('sm_impersonate_email');
  }

  /** @private */
  _getFromStorage(key, aliases = []) {
    try {
      const primary = this.storageType === 'localStorage' ? localStorage : sessionStorage;
      const fallback = this.storageType === 'localStorage' ? sessionStorage : localStorage;
      const current = primary.getItem(key) || fallback.getItem(key);
      if (current != null) return current;

      for (const alias of aliases) {
        const legacy = primary.getItem(alias) || fallback.getItem(alias);
        if (legacy != null) {
          // Migrate legacy key to canonical key lazily on first read.
          this._setInStorage(key, legacy);
          try {
            primary.removeItem(alias);
            fallback.removeItem(alias);
          } catch { /* ignore */ }
          return legacy;
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  /** @private */
  _setInStorage(key, value) {
    try {
      const primary = this.storageType === 'localStorage' ? localStorage : sessionStorage;
      const other = this.storageType === 'localStorage' ? sessionStorage : localStorage;
      if (value != null) {
        primary.setItem(key, value);
        other.removeItem(key);
      } else {
        primary.removeItem(key);
        other.removeItem(key);
      }
    } catch (e) {
      diag.error('Failed to write to storage', e);
    }
  }

  /** @private */
  _normalizeId(value) {
    if (value == null) return null;
    const str = String(value).trim();
    if (!str) return null;
    const lower = str.toLowerCase();
    if (lower === 'none' || lower === 'null' || lower === 'undefined') {
      return null;
    }
    return str;
  }
}
