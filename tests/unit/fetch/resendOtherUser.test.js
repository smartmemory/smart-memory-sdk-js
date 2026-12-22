// BUG-SDK-RESEND-OTHER-USER-1: a request that got a 401 is never sent again for another person.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthCore } from '../../../src/auth/AuthCore.js';
import { BaseAPI } from '../../../src/api/BaseAPI.js';
import { MemoryAPI } from '../../../src/api/MemoryAPI.js';
import { createAuthFetch } from '../../../src/fetch/authFetch.js';
import { subscribeProgress } from '../../../src/progress.ts';

const BASE = 'https://service.test';
const URL_JOB = `${BASE}/memory/job`;
const encode = value => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let serial = 0;
/** A token shaped like the service's own (service_common/auth/jwt.py: `sub`, `tenant_id`), new on every call. */
const jwt = (sub, tenant = 't1') => `${encode({ alg: 'HS256' })}.${encode({ sub, tenant_id: tenant, jti: String(serial++) })}.sig`;
const answer = (status, data = {}) => new Response(JSON.stringify(data), { status });
const bearer = call => new Headers(call[1].headers).get('Authorization');
const isRefresh = ([url]) => String(url).endsWith('/auth/refresh');

/** How a stopped request ends: an AbortError a page can tell apart and show. */
const STOPPED = {
  name: 'AbortError', detail: 'account_changed', message: 'Signed out or signed in as someone else, nothing was sent again',
};

let auth, transport;

/** What the apps do on a sign-in without a reload: optional sign-out, then token, user, tenant, workspace. */
function signIn(id, { tenant = 't1', token = jwt(id, tenant), signOut = true } = {}) {
  if (signOut) auth.clearLocalAuth({ reason: 'user' });
  auth.tokenManager.setAccessToken(token);
  auth.currentToken = token;
  auth.currentUser = { id, tenant_id: tenant };
  auth.tokenManager.setTenantId(tenant);
  auth.tokenManager.setWorkspaceId('ws');
  auth.notifyListeners();
  return token;
}
function newAuth(options = {}) {
  auth = new AuthCore({ mode: 'sso', storage: 'memory', apiBaseUrl: BASE, ...options });
  return auth;
}
beforeEach(() => {
  transport = vi.fn();
  vi.stubGlobal('fetch', transport);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  newAuth();
  signIn('person-a');
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** The first answer is a 401 that arrives after `change` ran; anything after it is a 200. */
const lateRefusal = change => transport.mockImplementationOnce(async () => { change(); return answer(401); })
  .mockImplementation(async () => answer(200));

const callers = {
  authFetch: () => createAuthFetch(auth)(URL_JOB, { method: 'POST', body: 'private text' }),
  request: () => new BaseAPI(auth).post('/memory/job', { text: 'private text' }),
  getConditional: () => new BaseAPI(auth).getConditional('/memory/job', { etag: '"1"' }),
  requestBinary: () => new BaseAPI(auth).requestBinary('/memory/job', { method: 'POST', body: 'private text' }),
};

describe.each(Object.entries(callers))('%s', (_name, send) => {
  it('is not sent again when another person of the same workspace signed in meanwhile', async () => {
    let tokenB;
    lateRefusal(() => { tokenB = signIn('person-b'); });
    await expect(send()).rejects.toMatchObject(STOPPED);
    expect(transport).toHaveBeenCalledOnce();
    expect(auth.currentToken).toBe(tokenB);
    expect(auth.currentUser.id).toBe('person-b');
  });
  it('is not sent again when the other person came without a sign-out', async () => {
    lateRefusal(() => signIn('person-b', { signOut: false }));
    await expect(send()).rejects.toMatchObject(STOPPED);
    expect(transport).toHaveBeenCalledOnce();
  });
  it('is not sent again when the same person is in another tenant now', async () => {
    lateRefusal(() => signIn('person-a', { tenant: 't2', signOut: false }));
    await expect(send()).rejects.toMatchObject(STOPPED);
    expect(transport).toHaveBeenCalledOnce();
  });
  it('is not sent again when the person signed out and nobody is signed in', async () => {
    lateRefusal(() => {
      auth.clearLocalAuth({ reason: 'user' });
      auth.tokenManager.setWorkspaceId('ws'); // the workspace check alone must not be what stops it
    });
    await expect(send()).rejects.toMatchObject(STOPPED);
    expect(transport).toHaveBeenCalledOnce();
    expect(auth.connection.snapshot).toMatchObject({ status: 'signed_out', signOutReason: 'user' });
  });
  it('is not sent again when the person changes while the token is being refreshed', async () => {
    transport.mockImplementation(async url => {
      if (!isRefresh([url])) return answer(transport.mock.calls.length === 1 ? 401 : 200);
      // Same token and session count, so the refresh itself has nothing to object to.
      auth.currentUser = { id: 'person-b', tenant_id: 't1' };
      return answer(200, { access_token: 'opaque-new' });
    });
    await expect(send()).rejects.toMatchObject(STOPPED);
    expect(transport.mock.calls.filter(call => !isRefresh(call))).toHaveLength(1);
  });
  it('is sent again once when another request of the same person already renewed the token', async () => {
    transport.mockImplementationOnce(async () => {
      transport.mockImplementationOnce(async () => answer(200, { access_token: 'renewed-opaque' }));
      await auth.refreshToken();
      return answer(401);
    }).mockImplementation(async () => answer(200));
    await send();
    const sends = transport.mock.calls.filter(call => !isRefresh(call));
    expect(sends).toHaveLength(2);
    expect(bearer(sends[1])).toBe('Bearer renewed-opaque');
    expect(transport).toHaveBeenCalledTimes(3);
  });
});

describe('who the token names', () => {
  it("stops when the other person's token is in place but the page still shows the first person", async () => {
    // Web, Studio and admin set the token first and the user after /auth/me answered.
    lateRefusal(() => { auth.currentToken = jwt('person-b'); });
    await expect(callers.request()).rejects.toMatchObject(STOPPED);
    expect(transport).toHaveBeenCalledOnce();
  });
  it('sends again when the app exchanged the Clerk session of the same person for a new token', async () => {
    const renewed = jwt('person-a');
    lateRefusal(() => { auth.currentToken = renewed; });
    await callers.request();
    expect(transport).toHaveBeenCalledTimes(2);
    expect(bearer(transport.mock.calls[1])).toBe(`Bearer ${renewed}`);
  });
  it('stops when the app put in a token that names nobody', async () => {
    lateRefusal(() => { auth.currentToken = 'opaque-from-the-app'; });
    await expect(callers.request()).rejects.toMatchObject(STOPPED);
    expect(transport).toHaveBeenCalledOnce();
  });
  it('stops when a renewal follows an unproven token, however many renewals came after', async () => {
    transport.mockImplementationOnce(async () => {
      auth.currentToken = 'opaque-from-the-app';
      transport.mockImplementationOnce(async () => answer(200, { access_token: 'renewed-from-it' }));
      await auth.refreshToken();
      return answer(401);
    }).mockImplementation(async () => answer(200));
    await expect(callers.request()).rejects.toMatchObject(STOPPED);
    expect(transport.mock.calls.filter(call => !isRefresh(call))).toHaveLength(1);
  });
  it('sends again when the user becomes known meanwhile and the token already named them', async () => {
    auth.currentUser = null;
    auth.tokenManager.setTenantId(null);
    lateRefusal(() => signIn('person-a', { signOut: false }));
    await callers.request();
    expect(transport).toHaveBeenCalledTimes(2);
  });
});

describe('cookie mode, no token in the page', () => {
  beforeEach(() => { newAuth(); signIn('person-a', { token: null }); });
  it('renews and sends again for the same person', async () => {
    transport.mockResolvedValueOnce(answer(401))
      .mockResolvedValueOnce(answer(200, { access_token: jwt('person-a') })).mockResolvedValueOnce(answer(200));
    await callers.request();
    expect(transport).toHaveBeenCalledTimes(3);
  });
  it("stops when the browser's cookies turn out to be another person's (signed in in another tab)", async () => {
    transport.mockResolvedValueOnce(answer(401))
      .mockResolvedValueOnce(answer(200, { access_token: jwt('person-b') })).mockResolvedValue(answer(200));
    await expect(callers.request()).rejects.toMatchObject(STOPPED);
    // The third call only asks who is signed in (BUG-SDK-REFRESH-INSTALLS-OTHER-USER-1).
    expect(transport.mock.calls.map(([url]) => String(url))).toEqual([URL_JOB, `${BASE}/auth/refresh`, `${BASE}/auth/me`]);
  });
  it('renews and sends again when nobody is known on either side', async () => {
    newAuth();
    transport.mockResolvedValueOnce(answer(401))
      .mockResolvedValueOnce(answer(200, { access_token: 'opaque' })).mockResolvedValueOnce(answer(200));
    await callers.request();
    expect(transport).toHaveBeenCalledTimes(3);
  });
  it('stops when a user appears meanwhile and nothing says it is the one who sent', async () => {
    auth.currentUser = null;
    lateRefusal(() => { auth.currentUser = { id: 'person-b', tenant_id: 't1' }; });
    await expect(callers.request()).rejects.toMatchObject(STOPPED);
    expect(transport).toHaveBeenCalledOnce();
  });
  it('sends again after the session check dropped a stale token of the same person', async () => {
    signIn('person-a');
    transport.mockImplementationOnce(async () => {
      transport.mockImplementationOnce(async () => answer(200, { id: 'person-a', tenant_id: 't1' }));
      await auth.clearIfSessionLost();
      return answer(401);
    }).mockImplementation(async () => answer(200));
    await callers.request();
    expect(auth.currentToken).toBeNull();
    expect(transport.mock.calls.filter(([url]) => url === URL_JOB)).toHaveLength(2);
  });
});

describe('the session of the person who is signed in now', () => {
  it('keeps its connection notice when the late 401 of the first person arrives', async () => {
    lateRefusal(() => { signIn('person-b'); auth.connection.report(URL_JOB, 'HTTP 503'); });
    await expect(callers.request()).rejects.toMatchObject(STOPPED);
    expect(auth.connection.snapshot).toEqual({ status: 'reconnecting', reason: 'HTTP 503' });
  });
  it.each([401, 200, 503])('keeps its connection notice when nothing proves it is the same person: late %s', async status => {
    transport.mockImplementationOnce(async () => {
      auth.currentToken = 'names-nobody';
      auth.connection.report(URL_JOB, 'notice of the current session');
      return answer(status);
    });
    await callers.request().catch(() => {});
    expect(auth.connection.snapshot).toEqual({ status: 'reconnecting', reason: 'notice of the current session' });
  });
  it('gets no "Refreshing session" notice left behind by the first person', async () => {
    transport.mockImplementation(async url => {
      if (!isRefresh([url])) return answer(401);
      auth.currentUser = { id: 'person-b', tenant_id: 't1' };
      return answer(200, { access_token: 'opaque-new' });
    });
    await expect(callers.request()).rejects.toMatchObject(STOPPED);
    expect(auth.connection.snapshot).toEqual({ status: 'connected', reason: null });
  });
  it.each([[503, answer], [0, () => { throw new TypeError('offline'); }]])('gets no notice from a late %s of the first person', async (status, reply) => {
    transport.mockImplementationOnce(async () => { signIn('person-b'); return reply(status); });
    await expect(callers.request()).rejects.toThrow();
    expect(auth.connection.snapshot.status).toBe('connected');
  });
  it('is neither checked nor cleared by the second 401 of the first person', async () => {
    let tokenB;
    transport.mockResolvedValueOnce(answer(401)).mockResolvedValueOnce(answer(200, { access_token: jwt('person-a') }))
      .mockImplementationOnce(async () => { tokenB = signIn('person-b'); return answer(401); })
      .mockImplementation(async () => answer(401));
    await expect(callers.request()).rejects.toMatchObject(STOPPED);
    expect(transport).toHaveBeenCalledTimes(3);
    expect(auth.currentToken).toBe(tokenB);
    expect(auth.connection.snapshot.status).toBe('connected');
  });
  it('is not cleared by a refused request that may not be sent again', async () => {
    lateRefusal(() => signIn('person-b'));
    await expect(new BaseAPI(auth).post('/memory/job', {}, { __isRetry: true })).rejects.toMatchObject(STOPPED);
    expect(transport).toHaveBeenCalledOnce();
  });
  it('keeps a new API key when the old one is refused late', async () => {
    newAuth({ mode: 'apiKey', apiKey: 'key-of-a' });
    lateRefusal(() => { auth.currentToken = 'key-of-b'; });
    await expect(callers.request()).rejects.toMatchObject(STOPPED);
    expect(transport).toHaveBeenCalledOnce();
    expect(auth.currentToken).toBe('key-of-b');
  });
});

it('names neither person nor token nor text in a log line or in the error', async () => {
  const tokens = [auth.currentToken];
  lateRefusal(() => tokens.push(signIn('person-b')));
  const error = await callers.request().catch(e => e);
  const said = [error.message, ...console.warn.mock.calls.flat()].join('\n');
  for (const secret of ['person-a', 'person-b', 'private text', ...tokens]) expect(said).not.toContain(secret);
});

describe('the other places that send twice', () => {
  it("a save is not retried after a 503 with another person's token, even before the page shows them", async () => {
    transport.mockImplementationOnce(async () => { auth.currentToken = jwt('person-b'); return answer(503); })
      .mockImplementation(async () => answer(200));
    await expect(new MemoryAPI(new BaseAPI(auth)).ingest('private text')).rejects.toMatchObject({ name: 'SubmitScopeChangedError' });
    expect(transport).toHaveBeenCalledOnce();
  });
  it.each([['another person', 'person-b', 1], ['the same person with a new token', 'person-a', 2]])('a progress stream reconnects only for the same person: %s', async (_case, id, connects) => {
    vi.useFakeTimers();
    try {
      const fetchFn = vi.fn(async () => new Response('down', { status: 503 }));
      const onError = vi.fn();
      const stream = subscribeProgress({ auth, baseUrl: BASE, runId: 'run', fetchFn, onEvent: vi.fn(), onError });
      await vi.advanceTimersByTimeAsync(0);
      expect(fetchFn).toHaveBeenCalledOnce();
      signIn(id, { signOut: false });
      await vi.advanceTimersByTimeAsync(1000);
      expect(fetchFn).toHaveBeenCalledTimes(connects);
      expect(onError).toHaveBeenCalledTimes(connects === 1 ? 1 : 0);
      stream.close();
    } finally { vi.useRealTimers(); }
  });
});

describe.each([
  ['another person', () => signIn('person-b', { signOut: false })],
  ['nobody provably the same', () => { auth.currentToken = 'names-nobody'; }],
])('a progress stream when the sign-in now is %s', (_case, change) => {
  const FRAME = `data: ${JSON.stringify({ run_id: 'run', seq: 1, kind: 'stage', status: 'ok', payload: {} })}\n\n`;
  let fetchFn, seen, stream;
  const settle = ms => vi.advanceTimersByTimeAsync(ms);
  /** Each entry answers one connection; a promise keeps that connection open until the test resolves it. */
  function follow(...replies) {
    fetchFn = vi.fn(async () => replies[fetchFn.mock.calls.length - 1]);
    seen = { onEvent: vi.fn(), onError: vi.fn(), onReconnect: vi.fn(), onComplete: vi.fn() };
    stream = subscribeProgress({ auth, baseUrl: BASE, runId: 'run', fetchFn, ...seen });
  }
  const held = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return Object.assign(promise, { resolve }); };
  const ended = connects => {
    expect(fetchFn).toHaveBeenCalledTimes(connects);
    expect(seen.onError).toHaveBeenCalledOnce();
    expect(seen.onError.mock.calls[0][0].message).toBe('Progress account changed; create a new subscription');
    expect(auth.connection.snapshot).toEqual({ status: 'connected', reason: null });
  };
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { stream.close(); vi.useRealTimers(); });

  it('does not reconnect', async () => {
    follow(new Response('down', { status: 503 }));
    await settle(0);
    change();
    await settle(60000);
    ended(1);
  });
  it('a late 401 neither refreshes nor checks the current session', async () => {
    const reply = held();
    follow(reply);
    change();
    const token = auth.currentToken;
    reply.resolve(answer(401));
    await settle(60000);
    ended(1);
    expect(transport).not.toHaveBeenCalled();
    expect(auth.currentToken).toBe(token);
  });
  it('a late second 401 does not check or clear the current session', async () => {
    const reply = held();
    follow(answer(401), reply);
    transport.mockResolvedValueOnce(answer(200, { access_token: jwt('person-a') }));
    await settle(0);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const clear = vi.spyOn(auth, 'clearIfSessionLost').mockResolvedValue();
    change();
    reply.resolve(answer(401));
    await settle(60000);
    ended(2);
    expect(clear).not.toHaveBeenCalled();
    expect(transport).toHaveBeenCalledOnce();
  });
  it('a late connection failure is not reported on the current session', async () => {
    const reply = held();
    const reasons = [];
    follow(reply);
    change();
    const off = auth.connection.subscribe(({ reason }) => reasons.push(reason));
    reply.resolve(answer(503));
    await settle(60000);
    off();
    ended(1);
    expect(reasons.filter(Boolean)).toEqual([]);
    expect(seen.onReconnect).not.toHaveBeenCalled();
  });
  it('an open stream delivers nothing more', async () => {
    let body;
    follow(new Response(new ReadableStream({ start(controller) { body = controller; } }), { headers: { 'content-type': 'text/event-stream' } }));
    await settle(0);
    body.enqueue(new TextEncoder().encode(FRAME));
    await settle(0);
    expect(seen.onEvent).toHaveBeenCalledOnce();
    change();
    body.enqueue(new TextEncoder().encode(FRAME));
    await settle(60000);
    expect(seen.onEvent).toHaveBeenCalledOnce();
    ended(1);
  });
});

it('a progress stream whose own refresh is refused still ends with that reason', async () => {
  const onError = vi.fn();
  transport.mockImplementation(async () => answer(401)); // refresh and /auth/me: this person is signed out
  subscribeProgress({ auth, baseUrl: BASE, runId: 'run', fetchFn: async () => answer(401), onEvent: vi.fn(), onError });
  await vi.waitFor(() => expect(onError).toHaveBeenCalled());
  expect(onError).toHaveBeenCalledOnce();
  expect(onError.mock.calls[0][0].name).toBe('SessionRefreshError');
  expect(auth.connection.snapshot.status).toBe('signed_out');
});

describe('two people of one workspace, signed in and out through the real AuthCore and TokenManager', () => {
  let cookie, jobs, held;
  const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
  const until = async check => { for (let i = 0; i < 100 && !check(); i++) await new Promise(r => setTimeout(r)); expect(check()).toBe(true); };
  /** Who the service would take the call for: the bearer first, else the browser's cookie. */
  const whoIs = init => {
    const token = new Headers(init.headers).get('Authorization');
    return token ? JSON.parse(atob(token.split('.')[1])).sub : cookie;
  };
  async function service(url, init = {}) {
    if (String(url) === `${BASE}/auth/me`) {
      const id = whoIs(init);
      return id ? answer(200, { id, tenant_id: 't1', default_workspace_id: 'ws' }) : answer(401);
    }
    if (String(url) === `${BASE}/auth/logout`) { cookie = null; return answer(200); }
    if (isRefresh([url])) {
      const token = jwt(cookie);
      await held.refresh?.promise;
      return answer(200, { access_token: token });
    }
    jobs.push(whoIs(init));
    return jobs.length === 1 ? held.job.promise : answer(200);
  }
  async function arrive(id, { token = true } = {}) {
    cookie = id;
    expect(await auth.bootstrapSession()).toBe(true);
    if (token) await auth.refreshToken();
    expect(auth.tokenManager.getUser().id).toBe(id);
    expect(auth.tokenManager.getWorkspaceId()).toBe('ws');
  }
  beforeEach(async () => {
    jobs = [];
    held = { job: deferred(), refresh: null };
    transport.mockImplementation(service);
    newAuth();
    await arrive('person-a');
  });

  it.each(Object.entries(callers))('%s: a late 401 of the first is not sent again for the second', async (_name, send) => {
    const ended = send().then(() => 'sent', error => error);
    await until(() => jobs.length === 1);
    await auth.logout();
    await arrive('person-b');
    const session = auth.currentToken;
    held.job.resolve(answer(401));
    expect(await ended).toMatchObject(STOPPED);
    expect(jobs).toEqual(['person-a']);
    // The second person goes on undisturbed.
    expect([auth.currentToken, auth.currentUser.id, auth.connection.snapshot.status]).toEqual([session, 'person-b', 'connected']);
    await send();
    expect(jobs).toEqual(['person-a', 'person-b']);
  });
  it.each(Object.entries(callers))('%s: nor when the second signs in while the refresh of the first runs', async (_name, send) => {
    held.refresh = deferred();
    const before = transport.mock.calls.filter(isRefresh).length;
    const ended = send().then(() => 'sent', error => error);
    held.job.resolve(answer(401));
    await until(() => transport.mock.calls.filter(isRefresh).length === before + 1);
    await auth.logout();
    await arrive('person-b', { token: false });
    held.refresh.resolve();
    expect(await ended).toMatchObject(STOPPED);
    expect(jobs).toEqual(['person-a']);
    expect([auth.currentToken, auth.currentUser.id, auth.connection.snapshot.status]).toEqual([null, 'person-b', 'connected']);
  });
  // The refresh itself still installs the other tab's person here: BUG-SDK-REFRESH-INSTALLS-OTHER-USER-1.
  it.each(Object.entries(callers))("%s: nor when the refresh brings the person of another tab", async (_name, send) => {
    cookie = 'person-b'; // another tab signed in; this page still shows the first person
    held.job.resolve(answer(401));
    const ended = await send().then(() => 'sent', error => error);
    expect(jobs).toEqual(['person-a']);
    expect(ended).toMatchObject({ name: 'AbortError' });
  });
  it('the first person alone is renewed and sent again once', async () => {
    held.job.resolve(answer(401));
    await callers.request();
    expect(jobs).toEqual(['person-a', 'person-a']);
  });
});
