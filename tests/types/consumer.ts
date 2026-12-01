import { SmartMemoryClient, APIError } from '@smartmemory/sdk-js';
import { SmartMemoryClient as CoreClient, APIError as CoreError } from '@smartmemory/sdk-js/core';

const client = new SmartMemoryClient({ apiKey: 'k', apiBaseUrl: 'http://localhost', storage: 'memory', fetchFn: fetch });
const core: CoreClient = new CoreClient({ apiKey: 'k', apiBaseUrl: () => 'http://localhost' });
const ac = new AbortController();

async function run(): Promise<void> {
  const ev = { event_id: 'e1', kind: 'guard_transition' };
  await client.policy.recordEnforcementEvent(ev);
  await client.policy.recordEnforcementEvent(ev, { signal: ac.signal });
  await client.memories.search('q');
  await client.memories.search('q', { topK: 5, signal: ac.signal });
  const receipt = await client.memories.create({ content: 'x', usePipeline: false });
  await core.memories.create({ content: 'x', signal: ac.signal });
  const id: string | undefined = receipt.item_id;
  void id;
  try { await client.memories.get('i'); } catch (e) {
    if (e instanceof APIError || e instanceof CoreError) { const s: number = e.status; void s; }
  }
}
void run;

// @ts-expect-error wrong argument type must not compile
client.policy.recordEnforcementEvent(1);
