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
    // True while another person's sign-in may be what is stored: reading then never moves a legacy key.
    this._readOnly = () => false;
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
    this._workspace = null;
    this._workspaceRevision++;
    if (this.storageType === 'memory') {
      this._memory = { access: null, refresh: null, user: null, tenant: null, workspace: null };
      return;
    }
    for (const key of Object.values(this.keys)) {
      try {
        localStorage.removeItem(key);
        sessionStorage.removeItem(key);
      } catch { /* ignore */ }
    }
    for (const aliases of Object.values(LEGACY_KEYS)) {
      for (const alias of aliases) {
        try {
          localStorage.removeItem(alias);
          sessionStorage.removeItem(alias);
        } catch { /* ignore */ }
      }
    }
  }

  /**
   * `clearAll()` for a page whose browser session was taken over by another person: storage is shared between tabs, so
   * what that person stored stays. Every entry of both storage areas is judged by itself, and one that stays is not
   * touched: removing it, even for a moment, would tell the other tabs of a sign-out.
   * @private
   */
  _clearOwn(isOwn) {
    const entries = this._judgedEntries(isOwn);
    if (this.storageType === 'memory') { this.clearAll(); return; }
    this._workspace = null;
    this._workspaceRevision++;
    for (const { area, key, own, primary } of entries) {
      // Nothing tells whose it is: this page writes only to its own area.
      if (!(own ?? primary)) continue;
      try {
        area.removeItem(key);
      } catch { /* ignore */ }
    }
  }

  /**
   * Every stored entry with `own`: true, false, or null when nothing tells. An entry that names nobody goes with the
   * user stored beside it (same area, legacy names with legacy names first), else with a token there that names someone.
   * `isOwn.user` answers true or false, `isOwn.token` also null.
   * @private
   */
  _judgedEntries(isOwn) {
    const parse = value => { try { return JSON.parse(value); } catch { return null; } };
    const verdictOf = ({ kind, value }) => {
      if (kind === 'access' || kind === 'refresh') return isOwn.token(value);
      const user = kind === 'user' ? parse(value) : null;
      return user ? isOwn.user(user) : null;
    };
    const entries = this._entries().map(entry => ({ ...entry, own: verdictOf(entry) }));
    return entries.map(entry => {
      if (entry.own !== null) return entry;
      const beside = entries.filter(other => other.primary === entry.primary && other.own !== null)
        .sort((a, b) => (b.legacy === entry.legacy) - (a.legacy === entry.legacy));
      return { ...entry, own: (beside.find(other => other.kind === 'user') ?? beside[0])?.own ?? null };
    });
  }

  /** What is stored under every name this client knows, in both areas, read without moving a legacy key. @private */
  _entries() {
    if (this.storageType === 'memory') {
      return Object.entries(this._memory).filter(([, value]) => value != null).map(([kind, value]) => (
        { kind, value: kind === 'user' ? JSON.stringify(value) : value, legacy: false, primary: true }));
    }
    const names = new Map(); // key -> kind; a name used for two kinds counts once
    for (const [kind, aliases] of Object.entries(LEGACY_KEYS)) for (const key of aliases) names.set(key, { kind, legacy: true });
    for (const [kind, key] of Object.entries(this.keys)) names.set(key, { kind, legacy: false });
    return [true, false].flatMap(primary => {
      try {
        const area = (this.storageType === 'localStorage') === primary ? localStorage : sessionStorage;
        return [...names].map(([key, name]) => ({ ...name, key, area, primary, value: area.getItem(key) }))
          .filter(({ value }) => value != null);
      } catch {
        return []; // no access to this area
      }
    });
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
          if (this._readOnly()) return legacy;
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
