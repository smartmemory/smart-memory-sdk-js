// BUG-SDK-JS-WORKSPACE-SHARED-STORAGE-1: the active workspace belongs to one client, never to shared storage.
// Real-use notes 1-3 (units/BUG-SDK-JS-WORKSPACE-SHARED-STORAGE-1/real-use-notes.md), run through the public client.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SmartMemoryClient } from '../src/api/SmartMemoryClient.js';
import { AuthCore } from '../src/auth/AuthCore.js';

const BASE = 'http://ws.invalid';
const PREF_KEY = 'smart_memory_workspace_preference';

function recorder(answer = () => ({ status: 200, body: {} })) {
  const calls = [];
  const fetchFn = vi.fn(async (url, init = {}) => {
    const headers = Object.fromEntries(new Headers(init.headers || {}));
    calls.push({ url: String(url), method: init.method || 'GET', headers });
    const { status, body } = answer(String(url), headers);
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  });
  return { calls, fetchFn };
}

// A signed-in browser client with the default storage, the way the web app builds one.
function browserClient(fetchFn, extra = {}) {
  localStorage.setItem('smart_memory_auth_token', 'jwt-same-person');
  return new SmartMemoryClient({ mode: 'custom', apiBaseUrl: BASE, fetchFn, ...extra });
}

describe('workspace per client (BUG-SDK-JS-WORKSPACE-SHARED-STORAGE-1)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('note 1: client B selecting a workspace never moves client A (default storage)', async () => {
    const { calls, fetchFn } = recorder();
    const a = browserClient(fetchFn);
    const b = browserClient(fetchFn);
    a.setWorkspaceId('ws-private');
    b.setWorkspaceId('ws-shared');
    await a.memories.ingest('private draft').catch(() => {});
    expect(calls.at(-1).headers['x-workspace-id']).toBe('ws-private');
    expect(a.getWorkspaceId()).toBe('ws-private');
    expect(b.getWorkspaceId()).toBe('ws-shared');
    // Nothing shared in storage names the active workspace.
    expect(localStorage.getItem('smart_memory_workspace_id')).toBeNull();
    expect(localStorage.getItem(PREF_KEY)).toBeNull();
  });

  it('note 1: a workspace left in the old shared key is never picked up by a new client', async () => {
    localStorage.setItem('smart_memory_workspace_id', 'ws-shared');
    const { calls, fetchFn } = recorder();
    const a = browserClient(fetchFn);
    a.setWorkspaceId('ws-private');
    await a.memories.ingest('private draft').catch(() => {});
    expect(calls.at(-1).headers['x-workspace-id']).toBe('ws-private');
    expect(browserClient(fetchFn).getWorkspaceId()).toBeNull();
  });

  it('note 1: API-key clients default to memory storage and stay apart', async () => {
    const { calls, fetchFn } = recorder();
    const a = new SmartMemoryClient({ apiBaseUrl: BASE, apiKey: 'sk-a', fetchFn });
    const b = new SmartMemoryClient({ apiBaseUrl: BASE, apiKey: 'sk-a', fetchFn });
    expect(a.auth.tokenManager.storageType).toBe('memory');
    a.setWorkspaceId('ws-private');
    b.setWorkspaceId('ws-shared');
    await a.memories.ingest('private draft').catch(() => {});
    expect(calls.at(-1).headers['x-workspace-id']).toBe('ws-private');
  });

  it('note 2: an explicit X-Workspace-Id is sent unchanged', async () => {
    const { calls, fetchFn } = recorder();
    const a = browserClient(fetchFn);
    a.setWorkspaceId('ws-shared');
    await a._api.request('/memory/items', { method: 'GET', headers: { 'X-Workspace-Id': 'ws-private' } });
    expect(calls.at(-1).headers['x-workspace-id']).toBe('ws-private');
    expect(a.auth.getAuthHeaders({ 'x-workspace-id': 'ws-explicit' })['x-workspace-id']).toBe('ws-explicit');
    expect(a.auth.getAuthHeaders()['X-Workspace-Id']).toBe('ws-shared');
  });

  it('note 3: a persisted preference is restored only after the credential is checked there', async () => {
    const { calls, fetchFn } = recorder((url, headers) => ({
      status: url.endsWith('/memory/workspaces/ws-pref') && headers['x-workspace-id'] === 'ws-pref' ? 200 : 404,
      body: { id: 'ws-pref' }
    }));
    const first = browserClient(fetchFn, { persistWorkspace: true });
    first.setWorkspaceId('ws-pref');
    expect(localStorage.getItem(PREF_KEY)).toBe('ws-pref');

    const reloaded = browserClient(fetchFn, { persistWorkspace: true });
    // Before the check the preference is not active: nothing is routed by it.
    expect(reloaded.getWorkspaceId()).toBeNull();
    expect(reloaded.auth.getAuthHeaders()['X-Workspace-Id']).toBeUndefined();
    const restored = await reloaded.restoreWorkspacePreference();
    expect(restored).toBe('ws-pref');
    expect(reloaded.getWorkspaceId()).toBe('ws-pref');
    const check = calls.find(c => c.url === BASE + '/memory/workspaces/ws-pref');
    expect(check.headers['x-workspace-id']).toBe('ws-pref');
    expect(check.headers.authorization).toBe('Bearer jwt-same-person');
  });

  it('note 3: a preference the credential cannot use is dropped with a warning, never routed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(PREF_KEY, 'ws-elsewhere');
    const { calls, fetchFn } = recorder(() => ({ status: 403, body: { detail: 'forbidden' } }));
    const c = browserClient(fetchFn, { persistWorkspace: true });
    expect(await c.restoreWorkspacePreference()).toBeNull();
    expect(c.getWorkspaceId()).toBeNull();
    expect(localStorage.getItem(PREF_KEY)).toBeNull();
    expect(warn).toHaveBeenCalled();
    await c.memories.ingest('x').catch(() => {});
    expect(calls.at(-1).headers['x-workspace-id']).toBeUndefined();
  });

  it('note 3: a transient failure keeps the preference stored but does not activate it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(PREF_KEY, 'ws-pref');
    const fetchFn = vi.fn(async () => { throw new TypeError('network down'); });
    const c = browserClient(fetchFn, { persistWorkspace: true });
    expect(await c.restoreWorkspacePreference()).toBeNull();
    expect(c.getWorkspaceId()).toBeNull();
    expect(localStorage.getItem(PREF_KEY)).toBe('ws-pref');
  });

  it('without persistWorkspace no preference is written or read', async () => {
    localStorage.setItem(PREF_KEY, 'ws-pref');
    const { calls, fetchFn } = recorder();
    const c = browserClient(fetchFn);
    c.setWorkspaceId('ws-a');
    expect(localStorage.getItem(PREF_KEY)).toBe('ws-pref');
    expect(await c.restoreWorkspacePreference()).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('note 3: a cookie session restores its checked preference over the server default and keeps it stored', async () => {
    localStorage.setItem(PREF_KEY, 'ws-pref');
    const seen = [];
    vi.stubGlobal('fetch', vi.fn(async (url, init = {}) => {
      seen.push({ url: String(url), headers: Object.fromEntries(new Headers(init.headers || {})) });
      const body = String(url).endsWith('/auth/me')
        ? { id: 'u1', tenant_id: 't1', default_workspace_id: 'ws-default' } : { id: 'ws-pref' };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
    try {
      const auth = new AuthCore({ mode: 'sso', apiBaseUrl: BASE, webAppUrl: 'http://web.invalid', persistWorkspace: true });
      expect(await auth.bootstrapSession()).toBe(true);
      expect(auth.tokenManager.getWorkspaceId()).toBe('ws-pref');
      expect(localStorage.getItem(PREF_KEY)).toBe('ws-pref');
      expect(seen.find(c => c.url === BASE + '/memory/workspaces/ws-pref').headers['x-workspace-id']).toBe('ws-pref');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('sign-out clears the active workspace and the stored preference', () => {
    const auth = new AuthCore({ mode: 'custom', apiBaseUrl: BASE, persistWorkspace: true });
    auth.tokenManager.setWorkspaceId('ws-a');
    auth.clearLocalAuth({ reason: 'user' });
    expect(auth.tokenManager.getWorkspaceId()).toBeNull();
    expect(localStorage.getItem(PREF_KEY)).toBeNull();
  });
// Fix r1 (review r1 M1): a restore answered after sign-out, a credential change or another pick is dropped.
  it('M1: sign-out while a restore is pending never reactivates or re-stores the old workspace', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(PREF_KEY, 'ws-old');
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const fetchFn = vi.fn(async () => { await gate; return new Response('{}', { status: 200 }); });
    const c = browserClient(fetchFn, { persistWorkspace: true });
    const pending = c.restoreWorkspacePreference();
    c.auth.clearLocalAuth({ reason: 'user' });
    expect(c.getWorkspaceId()).toBeNull();
    release();
    expect(await pending).toBeNull();
    expect(c.getWorkspaceId()).toBeNull();
    expect(localStorage.getItem(PREF_KEY)).toBeNull();
    expect(c.auth.getAuthHeaders()['X-Workspace-Id']).toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });

  it('M1: a credential change while a restore is pending drops the answer', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(PREF_KEY, 'ws-old');
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const fetchFn = vi.fn(async () => { await gate; return new Response('{}', { status: 403 }); });
    const c = browserClient(fetchFn, { persistWorkspace: true });
    const pending = c.restoreWorkspacePreference();
    c.auth.currentToken = 'jwt-another-person';
    release();
    expect(await pending).toBeNull();
    expect(c.getWorkspaceId()).toBeNull();
    // A stale refusal does not touch the stored preference either.
    expect(localStorage.getItem(PREF_KEY)).toBe('ws-old');
  });

  it('M1: a pick made and undone while a restore is pending still wins (revision, not value)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(PREF_KEY, 'ws-old');
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const fetchFn = vi.fn(async () => { await gate; return new Response('{}', { status: 200 }); });
    const c = browserClient(fetchFn, { persistWorkspace: true });
    const pending = c.restoreWorkspacePreference();
    c.auth.tokenManager.setWorkspaceId('ws-x', { persist: false });
    c.auth.tokenManager.setWorkspaceId(null, { persist: false });
    release();
    expect(await pending).toBeNull();
    expect(c.getWorkspaceId()).toBeNull();
  });

  // Fix r1 (review r1 M2): with a stored preference, bootstrap never publishes the account default.
  function bootstrapFetch(workspaceStatus, seen, gate) {
    return vi.fn(async (url, init = {}) => {
      const headers = Object.fromEntries(new Headers(init.headers || {}));
      seen.push({ url: String(url), workspace: headers['x-workspace-id'] ?? null });
      if (String(url).endsWith('/auth/me')) {
        return new Response(JSON.stringify({ id: 'u1', tenant_id: 't1', default_workspace_id: 'ws-shared' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (gate) await gate;
      return new Response('{}', { status: workspaceStatus });
    });
  }

  function listenAndRequest(auth, published, requested) {
    auth.addListener(state => {
      published.push(state.workspaceId);
      requested.push(auth.getAuthHeaders()['X-Workspace-Id'] ?? null);
    });
  }

  it('M2: a refused preference leaves the selection unresolved, never the shared default', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(PREF_KEY, 'ws-private');
    const seen = [];
    vi.stubGlobal('fetch', bootstrapFetch(403, seen));
    try {
      const auth = new AuthCore({ mode: 'sso', apiBaseUrl: BASE, webAppUrl: 'http://web.invalid', persistWorkspace: true });
      const published = [];
      const requested = [];
      listenAndRequest(auth, published, requested);
      expect(await auth.bootstrapSession()).toBe(true);
      expect(auth.isAuthenticated()).toBe(true);
      expect(auth.tokenManager.getWorkspaceId()).toBeNull();
      expect(auth.getAuthHeaders()['X-Workspace-Id']).toBeUndefined();
      expect(published).not.toContain('ws-shared');
      expect(requested).not.toContain('ws-shared');
      expect(seen.map(c => c.workspace)).not.toContain('ws-shared');
      expect(localStorage.getItem(PREF_KEY)).toBeNull();
      expect(warn).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('M2: a transient restore failure also leaves the selection unresolved', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(PREF_KEY, 'ws-private');
    const seen = [];
    vi.stubGlobal('fetch', bootstrapFetch(503, seen));
    try {
      const auth = new AuthCore({ mode: 'sso', apiBaseUrl: BASE, webAppUrl: 'http://web.invalid', persistWorkspace: true });
      expect(await auth.bootstrapSession()).toBe(true);
      expect(auth.tokenManager.getWorkspaceId()).toBeNull();
      expect(localStorage.getItem(PREF_KEY)).toBe('ws-private');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('M2: a listener requesting during bootstrap never sees the default while the preference is checked', async () => {
    localStorage.setItem(PREF_KEY, 'ws-private');
    const seen = [];
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    vi.stubGlobal('fetch', bootstrapFetch(200, seen, gate));
    try {
      const auth = new AuthCore({ mode: 'sso', apiBaseUrl: BASE, webAppUrl: 'http://web.invalid', persistWorkspace: true });
      const published = [];
      const requested = [];
      listenAndRequest(auth, published, requested);
      const boot = auth.bootstrapSession();
      await new Promise(resolve => setTimeout(resolve, 0));
      // While the check is pending nothing routes to the account default.
      expect(auth.tokenManager.getWorkspaceId()).toBeNull();
      expect(auth.getAuthHeaders()['X-Workspace-Id']).toBeUndefined();
      release();
      expect(await boot).toBe(true);
      expect(auth.tokenManager.getWorkspaceId()).toBe('ws-private');
      expect(published).toEqual(['ws-private']);
      expect(requested).toEqual(['ws-private']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('M1+M2: sign-out during the bootstrap restore ends signed out with no workspace', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(PREF_KEY, 'ws-private');
    const seen = [];
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    vi.stubGlobal('fetch', bootstrapFetch(200, seen, gate));
    try {
      const auth = new AuthCore({ mode: 'sso', apiBaseUrl: BASE, webAppUrl: 'http://web.invalid', persistWorkspace: true });
      const boot = auth.bootstrapSession();
      await new Promise(resolve => setTimeout(resolve, 0));
      auth.clearLocalAuth({ reason: 'user' });
      release();
      expect(await boot).toBe(false);
      expect(auth.tokenManager.getWorkspaceId()).toBeNull();
      expect(auth.currentUser).toBeNull();
      expect(localStorage.getItem(PREF_KEY)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('same class: sign-out while /auth/me is pending never repopulates the session', async () => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    vi.stubGlobal('fetch', vi.fn(async () => {
      await gate;
      return new Response(JSON.stringify({ id: 'u1', tenant_id: 't1', default_workspace_id: 'ws-shared' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
    try {
      const auth = new AuthCore({ mode: 'sso', apiBaseUrl: BASE, webAppUrl: 'http://web.invalid' });
      const boot = auth.bootstrapSession();
      auth.clearLocalAuth({ reason: 'user' });
      release();
      expect(await boot).toBe(false);
      expect(auth.currentUser).toBeNull();
      expect(auth.tokenManager.getWorkspaceId()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('without persistWorkspace bootstrap still publishes the server default (unchanged)', async () => {
    const seen = [];
    vi.stubGlobal('fetch', bootstrapFetch(200, seen));
    try {
      const auth = new AuthCore({ mode: 'sso', apiBaseUrl: BASE, webAppUrl: 'http://web.invalid' });
      const published = [];
      auth.addListener(state => published.push(state.workspaceId));
      expect(await auth.bootstrapSession()).toBe(true);
      expect(auth.tokenManager.getWorkspaceId()).toBe('ws-shared');
      expect(published).toEqual(['ws-shared']);
      expect(seen).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
