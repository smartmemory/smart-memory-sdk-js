/**
 * Public-entry credential census (SDK-JS-NODE-CALLER-1 fix r2): every delta-review leak row plus the redesign
 * eval's E1-E3 and two more found in fix r2, each driven through a public entry point with the inert marker.
 * A row leaks when the marker appears in the thrown message, stack, detail, cause, any own property (any depth,
 * enumerable or not) or any console argument.
 *
 * Used by tests/unit/diagnosticsMarker.test.js (against src) and from the command line against a built dist:
 *   node tests/probes/markerRows.mjs <dist dir>
 */
export const MARK = 'sdk-review-fake-bearer-123';
const REFRESH_MARK = 'sdk-review-fake-refresh-456';
const BASE = 'http://probe.invalid';

function contains(value, seen = new Set()) {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.includes(MARK) || value.includes(REFRESH_MARK);
  if (typeof value !== 'object' && typeof value !== 'function') return contains(String(value), seen);
  if (seen.has(value)) return false;
  seen.add(value);
  try { if (contains(String(value.message ?? ''), seen) || contains(String(value.stack ?? ''), seen)) return true; } catch { /* getter */ }
  for (const key of Reflect.ownKeys(value)) {
    let item;
    try { item = value[key]; } catch { continue; }
    if (contains(typeof key === 'string' ? key : '', seen) || contains(item, seen)) return true;
  }
  return false;
}

function where(error) {
  if (error === undefined) return [];
  const out = [];
  const check = (label, get) => { try { if (contains(get())) out.push(label); } catch { /* absent */ } };
  check('message', () => error?.message);
  check('stack', () => error?.stack);
  check('detail', () => error?.detail);
  check('cause', () => error?.cause);
  check('own properties', () => Object.fromEntries(Reflect.ownKeys(error ?? {}).map(k => [String(k), error[k]])));
  return out;
}

const headerDump = init => JSON.stringify(Object.fromEntries(new Headers(init?.headers ?? {})));
const jsonResponse = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Capture every console argument while `run` executes. */
async function withConsole(run) {
  const calls = [];
  const saved = {};
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) {
    saved[name] = console[name];
    console[name] = (...args) => { calls.push(args); };
  }
  const saveFetch = globalThis.fetch;
  try {
    const thrown = await run();
    await new Promise(resolve => setTimeout(resolve, 50)); // late warnings (a reconnect timer) are captured too
    return { thrown, calls };
  } finally {
    Object.assign(console, saved);
    globalThis.fetch = saveFetch;
  }
}

async function caught(promise) {
  try { await promise; return undefined; } catch (error) { return error; }
}

/** @param {{root: object, fetch: object, progress: object}} entry public modules */
export function rows(entry) {
  const { SmartMemoryClient, AuthCore, APIError, exchangeClerkSession } = entry.root;
  const client = fetchFn => {
    const c = new SmartMemoryClient({ apiKey: MARK, apiBaseUrl: BASE, storage: 'memory', fetchFn });
    c.setWorkspaceId('ws-probe');
    return c;
  };
  const jwtAuth = fetchFn => {
    const auth = new AuthCore({ mode: 'jwt', storage: 'memory', apiBaseUrl: BASE, fetchFn, endpoints: { logout: '/auth/logout' } });
    auth.tokenManager.setAccessToken(MARK);
    auth.tokenManager.setRefreshToken(REFRESH_MARK);
    auth.currentToken = MARK;
    return auth;
  };
  // The reviewer's delta 3 H1 probe: the name reads as `Error` once, then as the live Authorization header.
  const statefulThrow = (_url, init) => {
    const credential = new Headers(init?.headers).get('authorization');
    let calls = 0;
    throw { name: { toString: () => (calls++ ? credential : 'Error') } }; // eslint-disable-line no-throw-literal
  };
  const echoThrow = (_url, init) => { throw new Error(`transport failed, headers=${headerDump(init)} body=${init?.body}`); };
  return {
    'H1.0 search, transport throws an ordinary Error with the headers': () =>
      caught(client(echoThrow).memories.search('x')),
    'H1.1 search, transport throws the exported APIError with the headers': () =>
      caught(client((_u, init) => { throw new APIError(`proxy said ${headerDump(init)}`, 502, { headers: headerDump(init) }); }).memories.search('x')),
    'H1.2 createAuthFetch trusted request, transport Error with the headers': () => {
      const auth = jwtAuth(undefined);
      return caught(entry.fetch.createAuthFetch(auth, { fetchFn: echoThrow })(`${BASE}/memory/search`, { method: 'POST', body: '{}' }));
    },
    'H1.3 progress subscription with a bearer token, fetchFn throws the headers (first reconnect)': () => new Promise(resolve => {
      // fetch-event-source touches `document` on abort; plain Node has none (a browser-only library assumption).
      if (typeof globalThis.document === 'undefined') {
        globalThis.document = { hidden: false, visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
        globalThis.window ??= { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout };
      }
      let sub;
      sub = entry.progress.subscribeProgress({
        baseUrl: BASE, token: MARK, runId: 'run-1', fetchFn: echoThrow,
        onEvent() {}, onError: error => { sub?.close(); resolve(error); },
        onReconnect: () => { sub?.close(); resolve(undefined); },
      });
    }),
    'H1.4 create, 200 with schema_version echoing the Authorization value': () =>
      caught(client((_u, init) => jsonResponse(200, { schema_version: new Headers(init.headers).get('Authorization') ?? `Bearer ${MARK}`, run_id: 'r', status_url: '/s' }))
        .memories.create({ content: 'x', usePipeline: false, idempotencyKey: 'probe-key-1' })),
    'H1.5 HTTP 400, raw key inside ten nested detail objects': () => {
      let nested = { key: MARK };
      for (let i = 0; i < 10; i += 1) nested = { detail: nested };
      return caught(client(() => jsonResponse(400, nested)).memories.search('x'));
    },
    'H1.6 exchangeClerkSession, failed response echoes the Clerk bearer': () => {
      globalThis.fetch = async (_u, init) => new Response(`bad token ${new Headers(init.headers).get('Authorization')}`, { status: 401 });
      return caught(exchangeClerkSession({ apiBaseUrl: BASE, getToken: () => MARK }));
    },
    'E1 refresh, transport throws headers and body (refresh token)': () =>
      caught(jwtAuth(echoThrow).refreshManager.refresh()),
    'E2 session check after a failed refresh, transport throws the headers': async () => {
      const auth = jwtAuth(echoThrow);
      await auth.clearIfSessionLost();
      return undefined;
    },
    'E3 logout, global fetch throws the headers': async () => {
      globalThis.fetch = echoThrow;
      await jwtAuth(undefined).logout();
      return undefined;
    },
    'R2.1 search, 2xx body is not JSON and quotes the key (JSON parse error text)': () =>
      caught(client(() => new Response(`{"echo": ${MARK}}`, { status: 200, headers: { 'content-type': 'application/json' } })).memories.search('x')),
    'R2.2 HTTP 400, shallow body echoes the headers': () =>
      caught(client((_u, init) => jsonResponse(400, { detail: `rejected ${headerDump(init)}` })).memories.search('x')),
    'R2.3 save retry exhausted on transport loss with the headers in the error': () =>
      caught(client(echoThrow).memories.create({ content: 'x', usePipeline: false, idempotencyKey: 'probe-key-2' })),
    'R4.1 search, transport throws a stateful name that answers the request Authorization header (delta 3 H1)': () =>
      caught(client(statefulThrow).memories.search('x')),
    'R4.2 createAuthFetch trusted request, stateful name with the Authorization header (delta 3 H1)': () => {
      const auth = new AuthCore({ apiBaseUrl: BASE, apiKey: MARK, storage: 'memory' });
      return caught(entry.fetch.createAuthFetch(auth, { fetchFn: statefulThrow })(`${BASE}/memory/search`));
    },
    'R4.3 search, name, code and cause.code getters and Symbol.toPrimitive carry the header': () =>
      caught(client((_u, init) => {
        const credential = new Headers(init?.headers).get('authorization');
        const value = { name: { [Symbol.toPrimitive]: () => credential }, cause: { code: { toString: () => credential } } };
        throw Object.defineProperty(value, 'code', { get: () => credential });
      }).memories.search('x')),
    // Merge with 2.0.17 (GRAPH-REFRESH-NOT-FULL-1): the conditional full-graph GET is a separate request path.
    'G1.0 getFullGraph (conditional), transport throws an ordinary Error with the headers': () =>
      caught(client(echoThrow).graph.getFullGraph()),
    'G1.1 getFullGraph (conditional, with a kept ETag), stateful name answers the Authorization header': async () => {
      let first = true;
      const c = client((url, init) => {
        if (first) { first = false; return new Response('{"nodes":[]}', { status: 200, headers: { 'content-type': 'application/json', etag: '"e1"' } }); }
        return statefulThrow(url, init);
      });
      await c.graph.getFullGraph();
      return caught(c.graph.getFullGraph());
    },
    'G1.2 getFullGraph (conditional), 2xx body is not JSON and quotes the key': () =>
      caught(client(() => new Response(`{"echo": ${MARK}}`, { status: 200, headers: { 'content-type': 'application/json', etag: '"e2"' } })).graph.getFullGraph()),
    'G1.3 getFullGraph (conditional), HTTP 400 body echoes the headers': () =>
      caught(client((_u, init) => jsonResponse(400, { detail: `rejected ${headerDump(init)}` })).graph.getFullGraph()),
  };
}

/** Run every row; returns `[{row, leaks: [...]}]`. */
export async function census(entry) {
  const out = [];
  for (const [row, run] of Object.entries(rows(entry))) {
    const { thrown, calls } = await withConsole(run);
    const leaks = where(thrown);
    if (calls.some(args => args.some(arg => contains(arg)))) leaks.push('console');
    out.push({ row, leaks });
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dist = process.argv[2];
  const load = name => import(`${dist.replace(/\/$/, '')}/${name}`);
  const entry = { root: await load('index.js'), fetch: await load('fetch.js'), progress: await load('progress.js') };
  for (const { row, leaks } of await census(entry)) console.log(`${leaks.length ? 'LEAK' : 'clean'}  ${row}${leaks.length ? '  -> ' + leaks.join(', ') : ''}`);
}
