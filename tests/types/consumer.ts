import { SmartMemoryClient, APIError, MemoryAPI, SaveReceipt, newIdempotencyKey, awaitReceipt, AuthCore, createApiBaseUrl } from '@smartmemory/sdk-js';
import type { PolicyEnforcementEvent } from '@smartmemory/sdk-js';
import {
  SmartMemoryClient as CoreClient, APIError as CoreError, newIdempotencyKey as coreKey, awaitReceipt as coreAwait,
  AuthCore as CoreAuth, BaseAPI, MemoryAPI as CoreMemoryAPI, SaveReceipt as CoreReceipt,
} from '@smartmemory/sdk-js/core';

const client = new SmartMemoryClient({ apiKey: 'k', apiBaseUrl: 'http://localhost', storage: 'memory', fetchFn: fetch });
const core: CoreClient = new CoreClient({ apiKey: 'k', apiBaseUrl: () => 'http://localhost' });
const ac = new AbortController();

// A declaration-valid event carries every field the service requires.
const ev: PolicyEnforcementEvent = {
  event_id: 'e1', kind: 'guard_transition', run_id: 'r1', bundle_id: 'b1', runner: 'local',
  occurred_at: '2026-12-01T00:00:00Z', outcome: 'committed', resolved_by: 'agent', rules_evaluated: [],
};

async function run(): Promise<void> {
  const first = await client.policy.recordEnforcementEvent(ev);
  const edgeCount: number = first.edges; // a count, not a list
  const itemId: string = first.item_id;
  const created: boolean = first.created;
  void edgeCount; void itemId; void created;
  await client.policy.recordEnforcementEvent(ev, { signal: ac.signal });
  await client.memories.search('q');
  await client.memories.search('q', { topK: 5, signal: ac.signal });
  const receipt = await client.memories.create({ content: 'x', usePipeline: false });
  await core.memories.create({ content: 'x', signal: ac.signal });
  await core.memories.create({ content: 'x' }, { signal: ac.signal }); // trailing options form
  const id: string | undefined = receipt.item_id;
  void id;
  // legacy receipts carry null for both handle fields: narrowing against undefined alone is a type error
  const runId: string | null | undefined = receipt.run_id;
  const url: string | null | undefined = receipt.status_url;
  void runId; void url;
  try { await client.memories.get('i'); } catch (e) {
    if (e instanceof APIError || e instanceof CoreError) { const s: number = e.status; void s; }
  }
}
void run;

// constructors take what runtime takes
const baseApi = new BaseAPI(new CoreAuth({ apiKey: 'k', apiBaseUrl: 'http://localhost' }), { fetchFn: fetch });
const mem: MemoryAPI = new MemoryAPI(baseApi);
const mem2: CoreMemoryAPI = new CoreMemoryAPI(baseApi);
const rec: SaveReceipt = new SaveReceipt({ run_id: null, status_url: null });
const rec2: CoreReceipt = new CoreReceipt({});
void mem; void mem2; void rec; void rec2;

// value exports that existed before this patch stay importable from both entries
const k1: string = newIdempotencyKey();
const k2: string = coreKey();
void k1; void k2; void awaitReceipt; void coreAwait; void AuthCore; void createApiBaseUrl;

// @ts-expect-error wrong argument type must not compile
client.policy.recordEnforcementEvent(1);
// @ts-expect-error a two-field event is rejected by the service, so it must not compile
client.policy.recordEnforcementEvent({ event_id: 'x', kind: 'x' });
// @ts-expect-error a missing constructor argument must not compile
new MemoryAPI();
// @ts-expect-error a missing constructor argument must not compile
new SaveReceipt();

// 2.0.11 compatibility: the per-decision edge union keeps its three values, so a three-key lookup table still compiles.
import type { DecisionEffectsSnapshot } from '@smartmemory/sdk-js/decisionEffects';
type SnapshotEdgeType = DecisionEffectsSnapshot['data']['edges'][number]['type'];
export const edgeLabel: Record<SnapshotEdgeType, string> = { depends_on: 'a', comes_from: 'b', supersedes: 'c' };
