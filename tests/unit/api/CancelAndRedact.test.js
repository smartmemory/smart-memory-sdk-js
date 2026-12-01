import { afterEach, describe, expect, it, vi } from 'vitest';
import { SmartMemoryClient } from '../../../src/core.js';

const KEY = 'sm_test_FAKEKEY_9f8e7d6c5b4a';
const ok = body => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const make = fetchFn => {
  const client = new SmartMemoryClient({ apiKey: KEY, apiBaseUrl: 'http://localhost:1', storage: 'memory', fetchFn });
  client.setWorkspaceId('ws-test');
  return client;
};

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('cancellation (SDK-JS-NODE-CALLER-1 fix r1, MEDIUM 3 and 4, LOW 1)', () => {
  it('aborting during a Retry-After wait rejects at once with the signal reason and no second request', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchFn = vi.fn(async () => new Response('{}', { status: 503, headers: { 'content-type': 'application/json', 'retry-after': '5' } }));
    const client = make(fetchFn);
    const ac = new AbortController();
    const reason = new Error('deadline hit');
    reason.name = 'AbortError';
    setTimeout(() => ac.abort(reason), 20);
    const started = performance.now();
    const failure = await client.memories.create({ content: 'x', usePipeline: false, signal: ac.signal }).catch(e => e);
    expect(performance.now() - started).toBeLessThan(1000); // the 5 s wait did not run
    expect(failure).toBe(reason);
    // fix r2 (delta M3): the caller's own reason is never mutated; a caller that cancels passes its own key to retry.
    expect(Object.prototype.hasOwnProperty.call(failure, 'idempotencyKey')).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('a non-AbortError reason (AbortSignal timeout style) is thrown as is, not wrapped in APIError', async () => {
    const fetchFn = vi.fn((_u, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))));
    const client = make(fetchFn);
    const ac = new AbortController();
    const reason = new Error('timed out');
    reason.name = 'TimeoutError';
    queueMicrotask(() => ac.abort(reason));
    const failure = await client.memories.search('x', { signal: ac.signal }).catch(e => e);
    expect(failure).toBe(reason);
  });

  it('an already-aborted signal keeps its own reason', async () => {
    const fetchFn = vi.fn();
    const client = make(fetchFn);
    const ac = new AbortController();
    const reason = new Error('stop');
    ac.abort(reason);
    await expect(client.memories.search('x', { signal: ac.signal })).rejects.toBe(reason);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('create(params, { signal }) honors the trailing options form: no request when already aborted', async () => {
    const fetchFn = vi.fn(async () => ok({}));
    const client = make(fetchFn);
    const ac = new AbortController();
    ac.abort();
    await expect(client.memories.create({ content: 'x', usePipeline: false }, { signal: ac.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('create with no signal at all still sends once (no widening)', async () => {
    const fetchFn = vi.fn(async () => ok({ id: 'mem_1', status: 'created' }));
    const client = make(fetchFn);
    const receipt = await client.memories.create({ content: 'x', usePipeline: false, idempotencyKey: 'k1' });
    expect(receipt.item_id).toBe('mem_1');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('fix r2 (delta M3): a frozen caller reason during a Retry-After wait is rejected as is, never replaced', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchFn = vi.fn(async () => new Response('{}', { status: 503, headers: { 'content-type': 'application/json', 'retry-after': '1' } }));
    const client = make(fetchFn);
    const ac = new AbortController();
    const reason = Object.freeze(new Error('deadline'));
    setTimeout(() => ac.abort(reason), 5);
    const failure = await client.memories.create({ content: 'x', usePipeline: false, signal: ac.signal }).catch(e => e);
    expect(failure).toBe(reason);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('fix r2 (delta LOW 1): create without global Web Crypto still mints a key from node:crypto and sends once', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('crypto', undefined);
    const fetchFn = vi.fn(async () => ok({ id: 'mem_1', status: 'created' }));
    const client = make(fetchFn);
    const receipt = await client.memories.create({ content: 'x', usePipeline: false });
    expect(receipt.item_id).toBe('mem_1');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchFn.mock.calls[0][1].body).idempotency_key).toMatch(/^sm2_[0-9a-f-]{36}$/);
  });

  it('an already-aborted create needs no secure random source (checked before the key is minted)', async () => {
    vi.stubGlobal('crypto', undefined);
    const fetchFn = vi.fn();
    const client = make(fetchFn);
    const ac = new AbortController();
    ac.abort();
    await expect(client.memories.create({ content: 'x', usePipeline: false, signal: ac.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('the bearer credential never reaches a diagnostic (SDK-JS-NODE-CALLER-1 fix r1, MEDIUM 5)', () => {
  const warned = () => console.warn.mock.calls.flat().map(a => (typeof a === 'string' ? a : JSON.stringify(a) + String(a?.message))).join('\n');

  it('a fetchFn that throws request headers: warning, APIError message and detail carry no key', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchFn = async (_u, init) => { throw new Error(`socket hang up; headers=${JSON.stringify(init.headers)}`); };
    const client = make(fetchFn);
    const failure = await client.memories.search('x').catch(e => e);
    expect(failure.name).toBe('APIError');
    expect(failure.status).toBe(0);
    // fix r2: allow-only, the transport's own text is dropped; the class name is kept.
    expect(failure.message).toBe('Network request failed: Error');
    expect(JSON.stringify([failure.message, failure.detail, failure.stack?.split('\n')[0]])).not.toContain(KEY);
    expect(warn).toHaveBeenCalled();
    expect(warned()).not.toContain(KEY);
  });

  it('a raw key (no Bearer prefix) echoed in a thrown message is removed too', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const client = make(async () => { throw new Error(`bad credential ${KEY} rejected`); });
    const failure = await client.memories.search('x').catch(e => e);
    expect(failure.message).not.toContain(KEY);
    expect(warned()).not.toContain(KEY);
  });

  it('a service error body that echoes the credential is redacted in message and detail', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const body = { detail: { message: `invalid token Bearer ${KEY}`, echo: { authorization: `Bearer ${KEY}`, raw: KEY } } };
    const client = make(async () => new Response(JSON.stringify(body), { status: 400, headers: { 'content-type': 'application/json' } }));
    const failure = await client.memories.search('x').catch(e => e);
    expect(failure.status).toBe(400);
    expect(failure.message).toContain('invalid token');
    expect(JSON.stringify([failure.message, failure.detail])).not.toContain(KEY);
  });

  it('a plain-text error body is redacted', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const client = make(async () => new Response(`upstream said Bearer ${KEY}`, { status: 502, headers: { 'content-type': 'text/plain' } }));
    const failure = await client.memories.search('x').catch(e => e);
    expect(JSON.stringify([failure.message, failure.detail])).not.toContain(KEY);
    expect(warned()).not.toContain(KEY);
  });
});
