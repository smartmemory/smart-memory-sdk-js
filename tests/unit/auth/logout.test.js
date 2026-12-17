import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthCore } from '../../../src/auth/AuthCore.js';
import { APIError } from '../../../src/errors/APIError.js';

// BUG-SDK-JS-LOGOUT-CSRF-AND-LOGIN-ACTION-1. The stub answers like smart-memory-service routes/auth.py: a bearer is
// judged before any cookie, a cookie POST needs the CSRF header, /auth/refresh reads the body token before the cookie.
const BASE = 'https://service.test';
const CSRF = 'csrf-value';
const reply = (status, data = {}) => new Response(status === 204 ? null : JSON.stringify(data), { status });

function service({ bearer = null, access = false, refresh = false, override = {} } = {}) {
  const live = { bearer, access, refresh };
  const calls = [];
  const fetchFn = vi.fn(async (url, init = {}) => {
    const path = String(url).slice(BASE.length);
    const headers = new Headers(init.headers);
    calls.push({ path, method: init.method || 'GET', credentials: init.credentials, headers, body: init.body });
    if (override[path]) return override[path](init);
    const cookies = init.credentials === 'include';
    const auth = headers.get('authorization');
    const csrfMissing = cookies && !auth && (live.access || live.refresh) && headers.get('x-csrf-token') !== CSRF;
    if (path === '/auth/refresh') {
      if (csrfMissing && init.method === 'POST') return reply(403);
      const sent = JSON.parse(init.body || '{}').refresh_token;
      if (sent ? sent !== 'good-refresh' : !(cookies && live.refresh)) return reply(401);
      live.bearer = 'fresh';
      live.access = live.refresh = cookies;
      return reply(200, { access_token: 'fresh' });
    }
    const authed = auth ? auth === `Bearer ${live.bearer}` : cookies && live.access;
    if (path === '/auth/logout' && init.method === 'POST') {
      if (csrfMissing) return reply(403);
      if (!authed) return reply(401);
      Object.assign(live, { bearer: null, access: false, refresh: false });
      return reply(204);
    }
    return reply(authed ? 200 : 401);
  });
  return { live, calls, fetchFn, logouts: () => calls.filter(c => c.path === '/auth/logout') };
}

function client(fetchFn, { token = null, refreshToken = null, ...config } = {}) {
  const auth = new AuthCore({ mode: 'sso', storage: 'memory', apiBaseUrl: BASE, fetchFn, ...config });
  auth.currentToken = token;
  auth.tokenManager.setAccessToken(token);
  auth.tokenManager.setRefreshToken(refreshToken);
  auth.currentUser = { id: 'u1', tenant_id: 't1' };
  auth.tokenManager.setUser(auth.currentUser);
  const states = [];
  auth.addListener(s => states.push(s.isAuthenticated));
  return { auth, states };
}

let warn;
beforeEach(() => {
  document.cookie = `sm_csrf=${CSRF}`;
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  document.cookie = 'sm_csrf=; max-age=0';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const signedOut = auth => {
  expect(auth.isAuthenticated()).toBe(false);
  expect(auth.getCurrentUser()).toBeNull();
  expect(auth.connection.snapshot).toMatchObject({ status: 'signed_out', signOutReason: 'user' });
};
const nothingLive = s => expect(s.live).toEqual({ bearer: null, access: false, refresh: false });

describe('logout revokes the server session before it reports success', () => {
  it('cookie session: POST with credentials and the CSRF header', async () => {
    const s = service({ access: true, refresh: true });
    const { auth } = client(s.fetchFn, { endpoints: { logout: '/auth/logout' } });
    await expect(auth.logout()).resolves.toBeUndefined();
    const [call] = s.logouts();
    expect(call).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(call.headers.get('x-csrf-token')).toBe(CSRF);
    nothingLive(s);
    signedOut(auth);
  });

  it('cookie session over the global fetch: the CSRF header and the cookies go together (N05)', async () => {
    const s = service({ access: true, refresh: true });
    vi.stubGlobal('fetch', s.fetchFn);
    const { auth } = client(undefined, { endpoints: { logout: '/auth/logout' } });
    await auth.logout();
    expect(s.logouts()[0].credentials).toBe('include');
    expect(s.logouts()[0].headers.get('x-csrf-token')).toBe(CSRF);
    nothingLive(s);
    signedOut(auth);
  });

  it('a cookie client that names only the refresh endpoint still posts to /auth/logout (N06)', async () => {
    const s = service({ access: true, refresh: true });
    const { auth } = client(s.fetchFn, { endpoints: { refresh: '/auth/refresh' } });
    await auth.logout();
    expect(s.logouts()).toHaveLength(1);
    nothingLive(s);
    signedOut(auth);
  });

  it.each([
    ['stale bearer, live cookie', { access: true, refresh: true }, { token: 'stale' }],
    ['access cookie expired, refresh cookie live', { refresh: true }, {}],
    ['stale bearer and stale stored refresh token, refresh cookie live', { refresh: true }, { token: 'stale', refreshToken: 'stale-refresh' }],
    ['bearer client, access token expired, refresh token live', {},
      { token: 'stale', refreshToken: 'good-refresh', useCookieAuth: false, endpoints: { logout: '/auth/logout' } }],
  ])('%s: the live credential is still revoked', async (_name, live, config) => {
    const s = service(live);
    const { auth } = client(s.fetchFn, config);
    await auth.logout();
    expect(s.calls.length).toBeLessThanOrEqual(8);
    expect(s.logouts().length).toBeGreaterThan(1);
    expect(s.live.access || s.live.refresh || s.live.bearer).toBeFalsy();
    signedOut(auth);
    if (config.useCookieAuth === false) expect(s.calls.some(c => c.path === '/auth/refresh')).toBe(true);
  });

  it('nothing authenticates any more (every answer 401): signed out', async () => {
    const s = service();
    const { auth } = client(s.fetchFn, { token: 'stale', refreshToken: 'stale-refresh' });
    await auth.logout();
    signedOut(auth);
  });
});

describe('a refused or lost logout is an error and leaves the local session alone', () => {
  it.each([
    ['403', () => reply(403), 403],
    ['500', () => reply(500), 500],
    ['transport loss', () => { throw new TypeError('offline SECRET-BEARER'); }, 0],
  ])('%s', async (_name, answer, status) => {
    const s = service({ bearer: 'SECRET-BEARER', override: { '/auth/logout': answer } });
    const { auth, states } = client(s.fetchFn, { token: 'SECRET-BEARER' });
    const error = await auth.logout().then(() => null, e => e);
    expect(error).toBeInstanceOf(APIError);
    expect(error).toMatchObject({ status, detail: 'logout_failed' });
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.getCurrentUser()).toMatchObject({ id: 'u1' });
    expect(auth.connection.snapshot.status).not.toBe('signed_out');
    expect(states).not.toContain(false);
    expect(`${error.message} ${error.stack} ${JSON.stringify(warn.mock.calls)}`).not.toContain('SECRET-BEARER');
  });

  it.each([403, 404, 503])('logout 401 and refresh %s proves nothing: rejected', async status => {
    const s = service({ refresh: true, override: { '/auth/refresh': () => reply(status), '/auth/me': () => reply(503) } });
    const { auth } = client(s.fetchFn);
    await expect(auth.logout()).rejects.toMatchObject({ status, detail: 'logout_failed' });
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('refresh 403 with /auth/me 401 keeps identity until a successful retry', async () => {
    const override = { '/auth/refresh': () => reply(403), '/auth/me': () => reply(401) };
    const s = service({ refresh: true, override });
    const { auth, states } = client(s.fetchFn);
    auth.tokenManager.setWorkspaceId('w1');
    const events = [];
    auth.connection.subscribe(event => events.push(event.status));
    await expect(auth.logout()).rejects.toMatchObject({ status: 403, detail: 'logout_failed' });
    expect(states).toEqual([]);
    expect(events).toEqual(['connected']); // subscribe emits the initial snapshot
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.tokenManager.getUser()).toEqual({ id: 'u1', tenant_id: 't1' });
    expect(auth.tokenManager.getWorkspaceId()).toBe('w1');
    expect(s.calls.some(c => c.path === '/auth/me')).toBe(false);
    expect(s.live.refresh).toBe(true);

    delete override['/auth/refresh'];
    await auth.logout();
    expect(states).toEqual([false]);
    nothingLive(s);
    signedOut(auth);
  });

  it('stored 401 then cookie 403 never drops the stored credentials', async () => {
    const s = service({ refresh: true, override: {
      '/auth/refresh': init => reply(JSON.parse(init.body).refresh_token ? 401 : 403),
    } });
    const { auth, states } = client(s.fetchFn, { token: 'old', refreshToken: 'old-refresh' });
    await expect(auth.logout()).rejects.toMatchObject({ status: 403, detail: 'logout_failed' });
    expect(auth.tokenManager.getRefreshToken()).toBe('old-refresh');
    expect(auth.getCurrentToken()).toBe('old');
    expect(states).toEqual([]);
  });

  it('a renewed bearer stays private through a failed revoke and works on retry', async () => {
    const override = { '/auth/logout': init => reply(init.headers.Authorization === 'Bearer fresh' ? 503 : 401) };
    const s = service({ override });
    const onTokenRefresh = vi.fn();
    const { auth, states } = client(s.fetchFn, {
      token: 'old', refreshToken: 'good-refresh', useCookieAuth: false,
      endpoints: { logout: '/auth/logout' }, onTokenRefresh,
    });
    await expect(auth.logout()).rejects.toMatchObject({ status: 503, detail: 'logout_failed' });
    expect(states).toEqual([]);
    expect(onTokenRefresh).not.toHaveBeenCalled();
    expect(auth.getCurrentToken()).toBe('old');
    expect(auth.tokenManager.getAccessToken()).toBe('old');
    delete override['/auth/logout'];
    await auth.logout();
    expect(s.calls.filter(c => c.path === '/auth/refresh')).toHaveLength(1);
    expect(states).toEqual([false]);
    nothingLive(s);
    signedOut(auth);
  });

  it('does not retry with another tenant’s cookies after an account change', async () => {
    const s = service({ override: { '/auth/logout': () => {
      auth.currentUser = { id: 'u2', tenant_id: 't2' };
      auth.tokenManager.setTenantId('t2');
      return reply(401);
    } } });
    const { auth } = client(s.fetchFn, { token: 'old' });
    await expect(auth.logout()).rejects.toMatchObject({ detail: 'logout_failed' });
    expect(s.calls).toHaveLength(1);
    expect(auth.getCurrentUser().id).toBe('u2');
  });

  it('can be retried and then succeeds', async () => {
    let down = true;
    const s = service({ access: true, refresh: true });
    const { auth } = client(vi.fn((...a) => (down ? Promise.reject(new TypeError('offline')) : s.fetchFn(...a))));
    await expect(auth.logout()).rejects.toBeInstanceOf(APIError);
    down = false;
    await auth.logout();
    nothingLive(s);
    signedOut(auth);
  });
});

describe('logout without a server endpoint stays local', () => {
  it.each([
    ['bearer client with no logout endpoint', { token: 't', useCookieAuth: false }],
    ['explicit logout: null', { endpoints: { logout: null } }],
  ])('%s: no request, one warning', async (_name, config) => {
    const s = service();
    const { auth } = client(s.fetchFn, config);
    await auth.logout();
    expect(s.calls).toHaveLength(0);
    expect(JSON.stringify(warn.mock.calls)).toContain('not revoked');
    signedOut(auth);
  });
});
