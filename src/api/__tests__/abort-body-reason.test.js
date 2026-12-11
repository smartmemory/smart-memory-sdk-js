// @vitest-environment node
import { expect, it } from 'vitest';
import { AuditAPI } from '../AuditAPI.js';
import { MemoryAPI } from '../MemoryAPI.js';
import { BaseAPI } from '../BaseAPI.js';

const auth = {
  apiBaseUrl: 'https://sdk.invalid',
  getAuthHeaders: () => ({}),
  getRequestOptions: options => options,
};

for (const [kind, reason] of [['frozen object', Object.freeze({ cancelled: true })], ['NaN', NaN]]) {
  it.each([
    ['get', 200, 'application/json'],
    ['getConditional', 200, 'application/json'],
    ['requestBinary', 200, 'application/octet-stream'],
    ['get', 400, 'application/json'],
    ['get', 400, 'text/plain'],
  ])(`%s preserves a ${kind} reason while reading HTTP %i %s`, async (method, status, contentType) => {
    const caller = new AbortController();
    let chunkSent = false;
    const api = new BaseAPI(auth, {
      fetchFn: async (_url, { signal }) => new Response(new ReadableStream({
        start(stream) {
          // Fetch implementations may reject a body read with a generic AbortError.
          signal.addEventListener('abort', () => stream.error(new DOMException('Aborted', 'AbortError')), { once: true });
        },
        pull(stream) {
          if (chunkSent) {
            caller.abort(reason);
          } else {
            stream.enqueue(new Uint8Array([123]));
            chunkSent = true;
          }
        },
      }, { highWaterMark: 0 }), { status, headers: { 'Content-Type': contentType } }),
    });

    await expect(api[method]('/memory/okf/export', { signal: caller.signal })).rejects.toBe(reason);
  });

  it.each([
    ['audit export', 'application/x-ndjson', '{"event":"one"}\n'],
    ['ask stream', 'text/event-stream', 'event: answer_delta\ndata: {"text":"one"}\n\n'],
  ])(`%s preserves a ${kind} reason during the second read`, async (name, contentType, firstChunk) => {
    const caller = new AbortController();
    const api = new BaseAPI(auth, {
      fetchFn: async (_url, { signal }) => new Response(new ReadableStream({
        start(stream) {
          stream.enqueue(new TextEncoder().encode(firstChunk));
          signal.addEventListener('abort', () => stream.error(new DOMException('Aborted', 'AbortError')), { once: true });
        },
        // With no prefetch, pull runs when the second read needs more data.
        pull() {
          caller.abort(reason);
        },
      }, { highWaterMark: 0 }), { headers: { 'Content-Type': contentType } }),
    });
    const options = { signal: caller.signal };
    const iterator = name === 'audit export'
      ? (await new AuditAPI(api).exportEvents('test_abort', { ...options, since: '2026-12-01', until: '2026-12-02' })).lines
      : new MemoryAPI(api).askStream('question', options);

    expect((await iterator.next()).done).toBe(false);
    // toBe compares using Object.is, including for NaN.
    await expect(iterator.next()).rejects.toBe(reason);
  });

  it(`preserves a ${kind} reason before headers arrive`, async () => {
    const caller = new AbortController();
    const api = new BaseAPI(auth, {
      fetchFn: async () => {
        caller.abort(reason);
        throw reason;
      },
    });

    await expect(api.get('/memory/items', { signal: caller.signal })).rejects.toBe(reason);
  });
}
