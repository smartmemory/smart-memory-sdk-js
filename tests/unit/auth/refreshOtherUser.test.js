// BUG-SDK-REFRESH-INSTALLS-OTHER-USER-1: a renewed sign-in belongs to the same person, in the same tenant.
// Two tabs of one browser: two real AuthCores on one cookie jar and one localStorage, against a small fake service that
// answers like smart-memory-service routes/auth.py (a bearer before any cookie, the body refresh token before the
// cookie, refresh tokens usable once, every refresh sets the cookies).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthCore } from '../../../src/auth/AuthCore.js';
import { BaseAPI } from '../../../src/api/BaseAPI.js';
import { createAuthFetch } from '../../../src/fetch/authFetch.js';
import { holdAccount } from '../../../src/auth/requestIdentity.js';

const BASE = 'https://service.test';
const TEXT = 'private-words-of-person-a';
const A = { id: 'person-a', tenant_id: 'tenant-1', default_workspace_id: 'ws-1' };
const B = { id: 'person-b', tenant_id: 'tenant-1', default_workspace_id: 'ws-1' };
const A2 = { id: 'person-a', tenant_id: 'tenant-2', default_workspace_id: 'ws-2' };
const STOPPED = { name: 'AbortError', detail: 'account_changed' };
const encode = value => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const reply = (status, data = {}) => new Response(status === 204 ? null : JSON.stringify(data), { status });

let server, logged;

function browser() {
  let serial = 0;
  const access = new Map(); // token -> person, only while it is valid
  const refresh = new Map();
  const issued = [];
  const jar = { access: null, refresh: null };
  const calls = [];
  const override = {};
  const issue = (person, { readable = true } = {}) => {
    const token = kind => {
      const claims = { sub: person.id, tenant_id: person.tenant_id, kind, jti: String(serial++) };
      const value = readable ? `${encode({ alg: 'HS256' })}.${encode(claims)}.signature` : `opaque-${kind}-${serial++}`;
      issued.push(value);
      return value;
    };
    const pair = { access: token('access'), refresh: token('refresh') };
    access.set(pair.access, person);
    refresh.set(pair.refresh, person);
    return pair;
  };
  const fetchFn = vi.fn(async (url, init = {}) => {
    const path = String(url).slice(BASE.length);
    const headers = new Headers(init.headers);
    const cookies = init.credentials === 'include';
    const bearer = headers.get('authorization')?.replace(/^Bearer /, '') ?? null;
    const person = bearer ? access.get(bearer) : cookies ? access.get(jar.access) : undefined;
    const call = { path, bearer, body: init.body, as: person?.id ?? null, credentials: init.credentials };
    calls.push(call);
    await Promise.resolve();
    const special = await override[path]?.(call);
    if (special) return special;
    if (path === '/auth/refresh') {
      const sent = JSON.parse(init.body || '{}').refresh_token || (cookies ? jar.refresh : null);
      const owner = refresh.get(sent);
      if (!owner) return reply(401);
      refresh.delete(sent);
      const pair = issue(owner, server.issueOptions);
      if (cookies) Object.assign(jar, pair);
      return reply(200, { access_token: pair.access, refresh_token: pair.refresh });
    }
    if (!person) return reply(401);
    if (path === '/auth/me') return reply(200, person);
    if (path === '/auth/logout') {
      access.delete(bearer ?? jar.access);
      for (const [token, owner] of refresh) if (owner === person) refresh.delete(token); // the service revokes them all
      if (cookies) { refresh.delete(jar.refresh); Object.assign(jar, { access: null, refresh: null }); }
      return reply(204);
    }
    return reply(200, { ok: true });
  });
  const at = path => calls.filter(call => call.path === path);
  return {
    jar, calls, override, issue, issued, fetchFn, at, issueOptions: {},
    expireAccess: () => access.clear(),
    expireAccessOf: person => { for (const [token, owner] of access) if (owner === person) access.delete(token); },
    work: () => calls.filter(call => call.path.startsWith('/memory/')),
    valid: token => access.has(token) || refresh.has(token),
    alive: person => access.get(jar.access) === person && refresh.get(jar.refresh) === person,
  };
}

function tab(options = {}) {
  const auth = new AuthCore({ mode: 'sso', apiBaseUrl: BASE, fetchFn: server.fetchFn, ...options });
  const seen = [];
  auth.addListener(state => seen.push({ user: state.user?.id ?? null, tenant: state.user?.tenant_id ?? null, token: state.token }));
  return Object.assign(auth, { seen });
}

/** What an app does after a sign-in. `keep`: 'cookie' leaves no token in the page. The cookies change either way. */
function signIn(auth, person, { keep = 'tokens', cookies = true, readable = true } = {}) {
  const pair = server.issue(person, { readable });
  if (cookies) Object.assign(server.jar, pair);
  if (keep === 'tokens') {
    auth.tokenManager.setAccessToken(pair.access);
    auth.tokenManager.setRefreshToken(pair.refresh);
    auth.currentToken = pair.access;
  }
  auth.currentUser = person;
  auth.tokenManager.setUser(person);
  auth.tokenManager.setTenantId(person.tenant_id);
  auth.tokenManager.setWorkspaceId(person.default_workspace_id);
  auth.notifyListeners();
  return pair;
}

const save = auth => new BaseAPI(auth).post('/memory/job', { text: TEXT });
const saveByFetch = auth => createAuthFetch(auth)(`${BASE}/memory/job`, { method: 'POST', body: TEXT });
/** Nobody heard of, stored or sent a credential of `person` through this page. */
function expectNothingOf(auth, person, tokens) {
  expect(auth.seen.some(state => tokens.includes(state.token))).toBe(false);
  expect(auth.seen.some(state => state.user === person.id && state.tenant === person.tenant_id)).toBe(false);
  expect(tokens).not.toContain(auth.currentToken);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  server = browser();
  vi.stubGlobal('fetch', server.fetchFn);
  logged = [];
  for (const level of ['log', 'info', 'debug', 'warn', 'error']) {
    vi.spyOn(console, level).mockImplementation((...args) => {
      logged.push(args.map(arg => (arg instanceof Error ? `${arg.message} ${arg.stack}` : JSON.stringify(arg) ?? String(arg))).join(' '));
    });
  }
});
afterEach(() => {
  const text = logged.join('\n');
  for (const secret of [TEXT, A.id, B.id, A.tenant_id, A2.tenant_id, ...server.issued]) expect(text).not.toContain(secret);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each([['another person', B], ['the same person in another tenant', A2]])('the renewal answers for %s', (_name, other) => {
  /** Page A holds an expired access token and no refresh token of its own; the cookies are the other's by now. */
  function cookiesTaken() {
    const page = tab({ storage: 'memory' });
    signIn(page, A);
    page.tokenManager.setRefreshToken(null);
    page.seen.length = 0;
    server.expireAccess();
    const second = tab();
    const tokens = Object.values(signIn(second, other));
    return { page, second, tokens };
  }

  it('is not installed, not stored, not published and never sent', async () => {
    const { page, tokens } = cookiesTaken();
    await expect(save(page)).rejects.toMatchObject(STOPPED);
    const foreign = [...tokens, server.jar.access, server.jar.refresh];
    expectNothingOf(page, other, foreign);
    expect(foreign).not.toContain(page.tokenManager.getAccessToken());
    expect(foreign).not.toContain(page.tokenManager.getRefreshToken());
    await expect(save(page)).rejects.toMatchObject(STOPPED);
    await expect(saveByFetch(page)).rejects.toMatchObject(STOPPED);
    await expect(new BaseAPI(page).getConditional('/memory/job', {})).rejects.toMatchObject(STOPPED);
    await expect(new BaseAPI(page).requestBinary('/memory/job', { method: 'POST', body: TEXT })).rejects.toMatchObject(STOPPED);
    expect(server.work()).toHaveLength(1);
    expect(server.work()[0].as).toBeNull(); // the refused first send
  });

  it('ends signed out in this page only: no logout, the other tab stays signed in', async () => {
    const { page, second } = cookiesTaken();
    await expect(save(page)).rejects.toMatchObject(STOPPED);
    expect(page.isAuthenticated()).toBe(false);
    expect(page.currentUser).toBeNull();
    expect(page.connection.snapshot).toMatchObject({ status: 'signed_out', signOutReason: 'user' });
    expect(server.at('/auth/logout')).toHaveLength(0);
    expect(server.alive(other)).toBe(true);
    await save(second);
    expect(server.work().at(-1).as).toBe(other.id);
  });

  it('sends nothing while the server is being asked who is signed in', async () => {
    const { page } = cookiesTaken();
    let answerProbe;
    server.override['/auth/me'] = () => new Promise(resolve => { answerProbe = () => resolve(null); });
    const first = save(page).catch(error => error);
    await vi.waitFor(() => expect(answerProbe).toBeTypeOf('function'));
    await expect(save(page)).rejects.toMatchObject(STOPPED);
    await expect(saveByFetch(page)).rejects.toMatchObject(STOPPED);
    expect(server.work()).toHaveLength(1);
    answerProbe();
    expect(await first).toMatchObject(STOPPED);
    expect(page.isAuthenticated()).toBe(false);
  });

  it('stops every request that waits for the same renewal', async () => {
    const { page } = cookiesTaken();
    const results = await Promise.allSettled([save(page), saveByFetch(page)]);
    for (const result of results) expect(result.reason).toMatchObject(STOPPED);
    expect(server.at('/auth/refresh')).toHaveLength(1);
    expect(server.work()).toHaveLength(2); // the two refused first sends
  });

  it('is not used by a cookie page without any token either', async () => {
    const page = tab();
    signIn(page, A, { keep: 'cookie' });
    page.seen.length = 0;
    signIn(tab({ storage: 'memory' }), other);
    server.expireAccess();
    await expect(save(page)).rejects.toMatchObject(STOPPED);
    expectNothingOf(page, other, [server.jar.access, server.jar.refresh]);
    expect(page.isAuthenticated()).toBe(false);
    await expect(save(page)).rejects.toMatchObject(STOPPED);
    expect(server.work()).toHaveLength(1);
    expect(server.alive(other)).toBe(true);
  });

  it('bootstrapSession takes on the other session as a whole', async () => {
    const page = tab({ storage: 'memory' });
    signIn(page, A, { keep: 'cookie' });
    page.seen.length = 0;
    signIn(tab(), other);
    server.expireAccess();
    expect(await page.bootstrapSession()).toBe(true);
    expect(page.currentUser).toMatchObject({ id: other.id, tenant_id: other.tenant_id });
    expect(page.getTenantId()).toBe(other.tenant_id);
    expect(page.tokenManager.getWorkspaceId()).toBe(other.default_workspace_id);
    for (const state of page.seen) {
      if (state.token) expect([state.user, state.tenant]).toEqual([other.id, other.tenant_id]);
    }
    await save(page);
    expect(server.work().at(-1).as).toBe(other.id);
  });
});

describe('what the server says after such a renewal', () => {
  function page() {
    const auth = tab({ storage: 'memory' });
    signIn(auth, A);
    auth.tokenManager.setRefreshToken(null);
    server.expireAccess();
    Object.assign(server.jar, server.issue(B));
    return auth;
  }
  it.each([['401', () => reply(401)], ['503', () => reply(503)], ['nothing', () => { throw new TypeError('down'); }]])(
    '%s: signed out, and nothing goes out', async (_name, answer) => {
      const auth = page();
      server.override['/auth/me'] = answer;
      await expect(save(auth)).rejects.toMatchObject(STOPPED);
      expect(auth.isAuthenticated()).toBe(false);
      await expect(save(auth)).rejects.toMatchObject(STOPPED);
      expect(server.work()).toHaveLength(1);
      expect(server.at('/auth/logout')).toHaveLength(0);
    });
  it('still the same person: the page goes on, the foreign token is not used', async () => {
    const auth = page();
    server.override['/auth/me'] = () => reply(200, A);
    await expect(save(auth)).rejects.toMatchObject(STOPPED);
    expect(auth.currentUser.id).toBe(A.id);
    expect(auth.currentToken).toBeNull();
    server.override['/memory/job'] = () => reply(200);
    await save(auth);
    expect(server.work().at(-1).bearer).toBeNull();
  });
  it('a sign-in in the page ends the stop', async () => {
    const auth = page();
    await expect(save(auth)).rejects.toMatchObject(STOPPED);
    signIn(auth, B);
    await save(auth);
    expect(server.work().at(-1).as).toBe(B.id);
  });
  it('the same person signing in again ends it too', async () => {
    const auth = page();
    await expect(save(auth)).rejects.toMatchObject(STOPPED);
    signIn(auth, A);
    await save(auth);
    expect(server.work().at(-1).as).toBe(A.id);
  });
  it('a signed-out page does not renew the other session', async () => {
    const auth = page();
    await expect(save(auth)).rejects.toMatchObject(STOPPED);
    await expect(auth.refreshToken()).rejects.toMatchObject(STOPPED);
    expect(auth.currentToken).toBeNull();
    expect(server.at('/auth/refresh')).toHaveLength(1);
  });
});

describe('the refresh token stored by the other tab', () => {
  it('bearer pages: it is neither spent nor removed', async () => {
    const page = tab({ useCookieAuth: false });
    signIn(page, A, { cookies: false });
    const second = tab({ useCookieAuth: false });
    server.expireAccess();
    const theirs = signIn(second, B, { cookies: false });
    page.seen.length = 0;
    await expect(save(page)).rejects.toMatchObject(STOPPED);
    expect(server.at('/auth/refresh')).toHaveLength(0);
    expectNothingOf(page, B, Object.values(theirs));
    expect(page.isAuthenticated()).toBe(false);
    expect(second.tokenManager.getAccessToken()).toBe(theirs.access);
    expect(second.tokenManager.getRefreshToken()).toBe(theirs.refresh);
    expect(second.tokenManager.getUser()).toMatchObject({ id: B.id });
    server.expireAccess();
    await save(second);
    expect(server.work().at(-1).as).toBe(B.id);
  });
  it('cookie pages: a leftover of another person is skipped, the own cookie renews', async () => {
    const page = tab();
    signIn(page, B, { keep: 'cookie' });
    const leftover = server.issue(A).refresh;
    page.tokenManager.setRefreshToken(leftover);
    server.expireAccess();
    await save(page);
    expect(server.work().at(-1).as).toBe(B.id);
    expect(server.at('/auth/refresh').map(call => call.body)).toEqual(['{}']);
    expect(page.tokenManager.getRefreshToken()).not.toBe(leftover);
  });
});

describe('as before', () => {
  it.each([['readable', true], ['unreadable', false]])('an ordinary renewal with a %s token is sent again once', async (_name, readable) => {
    const page = tab();
    signIn(page, A, { readable });
    server.issueOptions = { readable };
    server.expireAccess();
    await save(page);
    expect(server.work().map(call => call.as)).toEqual([null, A.id]);
    expect(page.currentToken).toBe(server.jar.access);
    expect(page.tokenManager.getRefreshToken()).toBe(server.jar.refresh);
    expect(page.seen.at(-1)).toMatchObject({ user: A.id, token: server.jar.access });
    expect(server.at('/auth/me')).toHaveLength(0);
  });
  it('a first load without a known user renews and shows who the server names', async () => {
    const page = tab();
    Object.assign(server.jar, server.issue(B));
    server.expireAccess();
    expect(await page.bootstrapSession()).toBe(true);
    expect(page.currentUser).toMatchObject({ id: B.id });
    await save(page);
    expect(server.work().at(-1).as).toBe(B.id);
  });
  it('a tenant left in storage does not stop a page that knows no user', async () => {
    const page = tab();
    page.tokenManager.setTenantId('tenant-old');
    Object.assign(server.jar, server.issue(B));
    expect(await page.refreshToken()).toBe(server.jar.access);
  });
  it('a workspace switch does not matter to the renewal', async () => {
    const page = tab();
    signIn(page, A);
    page.tokenManager.setWorkspaceId('ws-9');
    server.expireAccess();
    await save(page);
    expect(server.work().at(-1).as).toBe(A.id);
    expect(page.tokenManager.getWorkspaceId()).toBe('ws-9');
  });
  it('a token exchanged by the app (Clerk) replaces the person as a whole', async () => {
    const page = tab({ storage: 'memory', useCookieAuth: false });
    signIn(page, A, { cookies: false });
    signIn(page, B, { cookies: false });
    server.expireAccess();
    await save(page);
    expect(server.work().at(-1).as).toBe(B.id);
  });
});

describe('the session check and the logout', () => {
  it('a session check that finds another person signs out here and stops later sends', async () => {
    const page = tab({ storage: 'memory' });
    signIn(page, A, { keep: 'cookie' });
    const second = tab();
    signIn(second, B);
    await page.clearIfSessionLost();
    expect(page.isAuthenticated()).toBe(false);
    await expect(save(page)).rejects.toMatchObject(STOPPED);
    expect(server.work()).toHaveLength(0);
    expect(server.at('/auth/logout')).toHaveLength(0);
    expect(server.alive(B)).toBe(true);
  });
  it('the renewal inside a logout never ends the other person’s session', async () => {
    const page = tab({ storage: 'memory' });
    signIn(page, A);
    page.tokenManager.setRefreshToken(null);
    server.expireAccess();
    // Only their refresh cookie is live, so both logout attempts answer 401 and the logout tries a renewal.
    Object.assign(server.jar, server.issue(B));
    server.expireAccess();
    page.seen.length = 0;
    await page.logout();
    expect(page.isAuthenticated()).toBe(false);
    expect(server.at('/auth/refresh')).toHaveLength(1);
    expect(server.alive(B)).toBe(true);
    expect(server.at('/auth/logout').some(call => call.as === B.id)).toBe(false);
    expectNothingOf(page, B, [server.jar.access, server.jar.refresh]);
    await expect(save(page)).rejects.toMatchObject(STOPPED);
  });
  it('a logout while the change is being settled stays in this page', async () => {
    const page = tab({ storage: 'memory' });
    signIn(page, A);
    page.tokenManager.setRefreshToken(null);
    server.expireAccess();
    Object.assign(server.jar, server.issue(B));
    let answerProbe;
    server.override['/auth/me'] = () => new Promise(resolve => { answerProbe = () => resolve(null); });
    const pending = save(page).catch(error => error);
    await vi.waitFor(() => expect(answerProbe).toBeTypeOf('function'));
    await page.logout();
    answerProbe();
    expect(await pending).toMatchObject(STOPPED);
    expect(page.isAuthenticated()).toBe(false);
    // Only what this page itself held was tried, without the cookies.
    expect(server.at('/auth/logout')).toEqual([expect.objectContaining({ credentials: 'omit', as: null })]);
    expect(server.alive(B)).toBe(true);
  });
  it('an ordinary logout with an expired access token still revokes the own session', async () => {
    const page = tab();
    signIn(page, A);
    server.expireAccess();
    await page.logout();
    expect(server.at('/auth/logout').at(-1).as).toBe(A.id);
    expect(server.jar).toEqual({ access: null, refresh: null });
    expect(page.isAuthenticated()).toBe(false);
  });
});

// BUG-SDK-JS-RELEASE-REVIEW-2028-1 M1: a sign-out in one page never ends the session of another person.
describe.each([['another person', B], ['the same person in another tenant', A2]])('logout, and the cookies are those of %s', (_name, other) => {
  const FAILED = { name: 'APIError', detail: 'logout_failed' };
  const logouts = () => server.at('/auth/logout');
  /** Never sent with the cookies alone, and the other session is live. */
  function expectTheirsUntouched() {
    expect(logouts().filter(call => call.bearer === null)).toHaveLength(0);
    expect(server.at('/auth/logout').some(call => call.as !== null && call.credentials !== 'omit')).toBe(false);
    expect(server.alive(other)).toBe(true);
  }
  /** Page A learned from a renewal that the cookies are the other's: held and signed out. */
  async function heldPage(options) {
    const page = tab(options);
    signIn(page, A);
    page.tokenManager.setRefreshToken(null);
    server.expireAccess();
    const second = tab();
    const theirs = signIn(second, other);
    if (options?.storage !== 'memory') page.tokenManager.setRefreshToken(null);
    await expect(save(page)).rejects.toMatchObject(STOPPED);
    expect(page.isAuthenticated()).toBe(false);
    if (options?.storage !== 'memory') second.tokenManager.setRefreshToken(theirs.refresh);
    Object.assign(server.jar, server.issue(other)); // whatever the renewal did, they are signed in
    server.calls.length = 0;
    return { page, second };
  }

  it('a page already signed out for them sends nothing, and stays stopped', async () => {
    const { page } = await heldPage({ storage: 'memory' });
    await page.logout();
    await page.logout();
    expect(server.calls).toHaveLength(0);
    expect(server.alive(other)).toBe(true);
    await expect(save(page)).rejects.toMatchObject(STOPPED);
    expect(server.work()).toHaveLength(0);
  });

  it('what they stored stays, and is not removed even for a moment (no sign-out for their tabs)', async () => {
    const { page, second } = await heldPage();
    const stored = { ...localStorage };
    expect(Object.keys(stored).length).toBeGreaterThanOrEqual(4);
    const removed = vi.spyOn(Storage.prototype, 'removeItem');
    const written = vi.spyOn(Storage.prototype, 'setItem');
    await page.logout();
    page.clearLocalAuth({ reason: 'user' });
    expect(removed.mock.calls.map(([key]) => key).filter(key => key in stored)).toEqual([]);
    expect(written).not.toHaveBeenCalled();
    expect({ ...localStorage }).toEqual(stored);
    expect(second.tokenManager.getUser()).toMatchObject({ id: other.id, tenant_id: other.tenant_id });
  });

  it('after a real sign-in in that page the next logout reaches the server', async () => {
    const { page } = await heldPage({ storage: 'memory' });
    await page.logout();
    signIn(page, A);
    await save(page);
    await page.logout();
    expect(logouts()).toEqual([expect.objectContaining({ as: A.id, credentials: 'include' })]);
    expect(server.jar).toEqual({ access: null, refresh: null });
  });

  it('a stale bearer: the cookies are asked about first, never signed out', async () => {
    const page = tab({ storage: 'memory' });
    signIn(page, A);
    page.tokenManager.setRefreshToken(null);
    server.expireAccess();
    Object.assign(server.jar, server.issue(other));
    await expect(page.logout()).resolves.toBeUndefined();
    expect(page.isAuthenticated()).toBe(false);
    expectTheirsUntouched();
    await page.logout();
    expectTheirsUntouched();
    await expect(save(page)).rejects.toMatchObject(STOPPED);
  });

  it.each([
    ['503', () => reply(503)], ['403', () => reply(403)], ['nobody', () => reply(200, {})],
    ['no tenant', () => reply(200, { id: A.id })], ['nothing', () => { throw new TypeError('down'); }],
  ])('a stale bearer, and /auth/me answers %s: rejected, nothing sent with the cookies alone', async (_answer, answer) => {
    const page = tab({ storage: 'memory' });
    signIn(page, A);
    page.tokenManager.setRefreshToken(null);
    server.expireAccess();
    Object.assign(server.jar, server.issue(other));
    server.override['/auth/me'] = answer;
    await expect(page.logout()).rejects.toMatchObject(FAILED);
    expect(page.isAuthenticated()).toBe(true);
    expectTheirsUntouched();
    delete server.override['/auth/me'];
    await page.logout(); // the retry gets an answer
    expect(page.isAuthenticated()).toBe(false);
    expectTheirsUntouched();
  });

  it('they sign in while the renewal of the logout is refused: the last try does not end their session', async () => {
    const page = tab({ storage: 'memory' });
    signIn(page, A);
    page.tokenManager.setRefreshToken(null);
    server.expireAccess();
    Object.assign(server.jar, { access: null, refresh: null });
    server.override['/auth/refresh'] = () => {
      Object.assign(server.jar, server.issue(other));
      return reply(401);
    };
    await page.logout();
    expect(page.isAuthenticated()).toBe(false);
    expectTheirsUntouched();
  });

  it('a live bearer of the held page is revoked alone, without the cookies', async () => {
    const page = tab({ storage: 'memory' });
    const mine = signIn(page, A);
    Object.assign(server.jar, server.issue(other));
    holdAccount(page);
    server.override['/auth/logout'] = () => reply(503);
    await expect(page.logout()).rejects.toMatchObject({ ...FAILED, status: 503 });
    expect(page.isAuthenticated()).toBe(true);
    delete server.override['/auth/logout'];
    await page.logout();
    expect(logouts()).toHaveLength(2);
    for (const call of logouts()) expect(call).toMatchObject({ bearer: mine.access, credentials: 'omit' });
    expect([server.valid(mine.access), server.valid(mine.refresh)]).toEqual([false, false]);
    expect(page.isAuthenticated()).toBe(false);
    expectTheirsUntouched();
  });

  it('so is its stored refresh token, once the bearer is stale', async () => {
    const page = tab({ storage: 'memory' });
    const mine = signIn(page, A);
    server.expireAccess();
    Object.assign(server.jar, server.issue(other));
    const theirs = { ...server.jar };
    await page.logout();
    expect(server.at('/auth/refresh')).toEqual([expect.objectContaining({ credentials: 'omit' })]);
    expect(logouts().at(-1)).toMatchObject({ as: A.id, credentials: 'omit' });
    expect(server.valid(mine.refresh)).toBe(false);
    expect(server.jar).toEqual(theirs);
    expectTheirsUntouched();
  });
});

describe('logout of the person whose cookies they are goes to the server as before', () => {
  it('a stale bearer with the own cookies', async () => {
    const page = tab({ storage: 'memory' });
    signIn(page, A);
    page.tokenManager.setRefreshToken(null);
    server.expireAccess();
    Object.assign(server.jar, server.issue(A));
    await page.logout();
    expect(server.at('/auth/logout').at(-1)).toMatchObject({ as: A.id, bearer: null, credentials: 'include' });
    expect(server.jar).toEqual({ access: null, refresh: null });
    expect(page.isAuthenticated()).toBe(false);
  });

  it.each([['a failed session check', () => reply(503)], ['no answer', () => { throw new TypeError('down'); }]])(
    '%s is not another person: the logout still goes out', async (_name, answer) => {
      const page = tab({ storage: 'memory' });
      signIn(page, A, { keep: 'cookie' });
      server.override['/auth/me'] = answer;
      await page.clearIfSessionLost();
      expect(page.isAuthenticated()).toBe(true);
      await page.logout();
      expect(server.at('/auth/logout')).toEqual([expect.objectContaining({ as: A.id, credentials: 'include' })]);
      expect(server.jar).toEqual({ access: null, refresh: null });
    });
});

// What is left (brief item 7): nothing in a page without a token shows that the cookie changed hands.
it('known limit: a cookie page without a token sends once more after the cookies changed hands', async () => {
  const page = tab({ storage: 'memory' });
  signIn(page, A, { keep: 'cookie' });
  signIn(tab(), B);
  await save(page);
  expect(server.work().at(-1)).toMatchObject({ as: B.id, bearer: null });
});
