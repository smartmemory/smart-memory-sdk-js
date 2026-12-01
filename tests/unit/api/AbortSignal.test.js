import { describe, expect, it, vi } from 'vitest';
import { SmartMemoryClient } from '../../../src/core.js';

function makeClient() {
  const fetchFn = vi.fn(async (_url, init) => {
    if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    return new Response(JSON.stringify({ items: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  const client = new SmartMemoryClient({ apiKey: 'test-key', apiBaseUrl: 'http://localhost:1', storage: 'memory', fetchFn });
  client.setWorkspaceId('ws-test');
  return { client, fetchFn };
}

describe('optional abort signal (SDK-JS-NODE-CALLER-1)', () => {
  const calls = {
    recordEnforcementEvent: (c, signal) => c.policy.recordEnforcementEvent({ event_id: 'e1', kind: 'x' }, { signal }),
    search: (c, signal) => c.memories.search('x', { signal }),
    create: (c, signal) => c.memories.create({ content: 'x', usePipeline: false, signal }),
  };

  for (const [name, call] of Object.entries(calls)) {
    it(`${name}: an already-aborted signal rejects with AbortError and makes no request`, async () => {
      const { client, fetchFn } = makeClient();
      const ac = new AbortController();
      ac.abort();
      await expect(call(client, ac.signal)).rejects.toMatchObject({ name: 'AbortError' });
      expect(fetchFn).not.toHaveBeenCalled();
    });
  }

  it('search without options still works', async () => {
    const { client, fetchFn } = makeClient();
    await client.memories.search('x');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});
