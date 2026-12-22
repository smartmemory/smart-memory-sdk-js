/**
 * The caller's abort reason leaves by identity, whatever it is (SDK-JS-NODE-CALLER-1 fix r4, delta 3 M2):
 * null, a string, a frozen Error, or an object whose every property read throws. No property of it is read.
 */
import { describe, it, expect } from 'vitest';
import { SmartMemoryClient, AuthCore } from '../../src/index.js';
import { createAuthFetch } from '../../src/fetch/index.js';
import { readStreamChunk } from '../../src/api/abort.js';

const BASE = 'http://probe.invalid';
const hostile = () => new Proxy({}, { get() { throw new Error('reason property read'); }, getPrototypeOf() { throw new Error('reason prototype read'); } });
const reasons = { null: () => null, string: () => 'deadline', frozen: () => Object.freeze(new Error('deadline')), hostile };

const pending = signal => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
const client = fetchFn => new SmartMemoryClient({ apiBaseUrl: BASE, apiKey: 'sdk-review-fake-bearer-123', storage: 'memory', fetchFn });
const rejection = async promise => { try { await promise; } catch (error) { return { error }; } return { resolved: true }; };

describe('abort reason identity', () => {
  for (const [kind, make] of Object.entries(reasons)) {
    for (const phase of ['pre', 'inflight', 'backoff']) {
      it(`create, ${kind} reason, ${phase}`, async () => {
        const ac = new AbortController();
        const reason = make();
        if (phase === 'pre') ac.abort(reason);
        const c = client(async (_u, init) => (phase === 'inflight'
          ? pending(init.signal ?? ac.signal)
          : new Response('{}', { status: 503, headers: { 'retry-after': '1' } })));
        if (phase !== 'pre') setTimeout(() => ac.abort(reason), 5);
        const out = await rejection(c.memories.create({ content: 'x', usePipeline: false, idempotencyKey: 'abort-k', signal: ac.signal }));
        expect(out.error).toBe(reason);
      });
    }
    it(`search (request path), ${kind} reason, in flight`, async () => {
      const ac = new AbortController();
      const reason = make();
      const c = client(async (_u, init) => pending(init.signal ?? ac.signal));
      setTimeout(() => ac.abort(reason), 5);
      expect((await rejection(c.memories.search('x', { signal: ac.signal }))).error).toBe(reason);
    });
    it(`requestBinary, ${kind} reason, in flight`, async () => {
      const ac = new AbortController();
      const reason = make();
      const c = client(async (_u, init) => pending(init.signal ?? ac.signal));
      setTimeout(() => ac.abort(reason), 5);
      expect((await rejection(c._api.requestBinary('/x', { method: 'GET', signal: ac.signal }))).error).toBe(reason);
    });
    it(`createAuthFetch, ${kind} reason, in flight`, async () => {
      const ac = new AbortController();
      const reason = make();
      const auth = new AuthCore({ apiBaseUrl: BASE, apiKey: 'sdk-review-fake-bearer-123', storage: 'memory' });
      const f = createAuthFetch(auth, { fetchFn: async (_u, init) => pending(init.signal ?? ac.signal) });
      setTimeout(() => ac.abort(reason), 5);
      expect((await rejection(f(`${BASE}/memory/search`, { signal: ac.signal }))).error).toBe(reason);
    });
    // Merge with 2.0.17 (GRAPH-REFRESH-NOT-FULL-1): the conditional full-graph GET is its own request path.
    it(`graph.getFullGraph (conditional path), ${kind} reason, in flight`, async () => {
      const ac = new AbortController();
      const reason = make();
      const c = client(async (_u, init) => pending(init.signal ?? ac.signal));
      setTimeout(() => ac.abort(reason), 5);
      expect((await rejection(c.graph.getFullGraph(undefined, { signal: ac.signal }))).error).toBe(reason);
    });
    it(`graph.getFullGraph (conditional path), ${kind} reason, already aborted: no request`, async () => {
      const ac = new AbortController();
      const reason = make();
      ac.abort(reason);
      let fetches = 0;
      const c = client(async () => { fetches += 1; return new Response('{}', { status: 200 }); });
      expect((await rejection(c.graph.getFullGraph(undefined, { signal: ac.signal }))).error).toBe(reason);
      expect(fetches).toBe(0);
    });
    it(`awaitReceipt, ${kind} reason, during the wait`, async () => {
      const ac = new AbortController();
      const reason = make();
      const c = client(async (_u, init) => pending(init.signal ?? ac.signal));
      setTimeout(() => ac.abort(reason), 5);
      const receipt = { status_url: '/memory/ingest/status/r1', terminal: false, status: 'pending' };
      expect((await rejection(c.memories.awaitReceipt(receipt, { signal: ac.signal, timeoutMs: 2000 }))).error).toBe(reason);
    });
  }
});

describe('abort reason identity, typed-error mappers', () => {
  for (const [kind, make] of Object.entries(reasons)) {
    const inFlight = async run => {
      const ac = new AbortController();
      const reason = make();
      setTimeout(() => ac.abort(reason), 5);
      return { reason, out: await rejection(run(client(async (_u, init) => pending(init.signal ?? ac.signal)), ac.signal)) };
    };
    it(`vector.stats, ${kind} reason`, async () => {
      const { reason, out } = await inFlight((c, signal) => c.vector.stats({ signal }));
      expect(out.error).toBe(reason);
    });
    it(`decisions.getDecisionMap, ${kind} reason`, async () => {
      const { reason, out } = await inFlight((c, signal) => c.decisions.getDecisionMap({}, { signal }));
      expect(out.error).toBe(reason);
    });
    it(`pipeline.awaitReceipt, ${kind} reason`, async () => {
      const receipt = { status_url: '/memory/status/r1', terminal: false, status: 'pending', run_id: 'r1' };
      const { reason, out } = await inFlight((c, signal) => c.pipeline.awaitReceipt(receipt, { signal, timeoutMs: 2000 }));
      expect(out.error).toBe(reason);
    });
  }

  it('a frozen reason is never mutated (no key or refusal fields attached)', async () => {
    const ac = new AbortController();
    const reason = new Error('deadline');
    const keys = Reflect.ownKeys(reason).length;
    setTimeout(() => ac.abort(reason), 5);
    const c = client(async (_u, init) => pending(init.signal ?? ac.signal));
    await rejection(c.decisions.getDecisionMap({}, { signal: ac.signal }));
    await rejection(c.memories.create({ content: 'x', usePipeline: false, idempotencyKey: 'abort-k', signal: ac.signal }));
    expect(Reflect.ownKeys(reason).length).toBe(keys);
  });

  it('a stream read that breaks without an abort leaves as an SDK error, not with the text of the transport', async () => {
    const { error } = await rejection(readStreamChunk({ read: async () => { throw new Error('private text of the transport'); } }));
    expect(error).toBeInstanceOf(TypeError);
    expect(String(error.message)).not.toContain('private text');
  });
});
