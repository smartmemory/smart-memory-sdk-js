import { SmartMemoryClient, APIError, MemoryAPI, SaveReceipt, newIdempotencyKey, awaitReceipt, AuthCore, createApiBaseUrl } from '@smartmemory/sdk-js';
import type { HeldForReviewResult, PolicyEnforcementEvent } from '@smartmemory/sdk-js';
import {
  SmartMemoryClient as CoreClient, APIError as CoreError, newIdempotencyKey as coreKey, awaitReceipt as coreAwait,
  AuthCore as CoreAuth, BaseAPI, MemoryAPI as CoreMemoryAPI, SaveReceipt as CoreReceipt,
} from '@smartmemory/sdk-js/core';

const client = new SmartMemoryClient({ apiKey: 'k', apiBaseUrl: 'http://localhost', storage: 'memory', fetchFn: fetch });
const core: CoreClient = new CoreClient({ apiKey: 'k', apiBaseUrl: () => 'http://localhost' });
const ac = new AbortController();

// A declaration-valid event is one the service's validator accepts (fix r2, delta M2: the same body the proof sends).
const ev: PolicyEnforcementEvent = {
  event_id: 'e1', kind: 'guard_transition', run_id: 'r1', bundle_id: 'c'.repeat(64), runner: 'local',
  occurred_at: '2026-12-01T00:00:00Z', outcome: 'committed', resolved_by: 'agent',
  rules_evaluated: [{
    rule_id: 'dec-1#0', met: true, predicate_type: 'judged',
    source: { record_id: 'dec-1', memory_type: 'decision', version: 2, content_hash: 'a'.repeat(64), chain_hash: 'b'.repeat(64), workspace_id: 'ws' },
  }],
};

// The two inputs the service validator rejected in the delta review no longer type-check.
// @ts-expect-error guard_transition needs at least one verdict
const emptyRules: PolicyEnforcementEvent = { ...ev, kind: 'guard_transition', rules_evaluated: [] };
// @ts-expect-error a verdict needs rule_id, source, met and predicate_type
const blankVerdict: PolicyEnforcementEvent = { ...ev, rules_evaluated: [{}] };
// @ts-expect-error kind is one of the service's three
const badKind: PolicyEnforcementEvent = { ...ev, kind: 'other' };
void emptyRules; void blankVerdict; void badKind;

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

// BUG-SDK-JS-UPDATE-RECEIPT-TYPE-1: the result type of `update` follows `expectedRevision`, on both entries.
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Legacy = Record<string, any> | HeldForReviewResult;
declare const maybeRevision: number | undefined;
declare const optionsFromElsewhere: { expectedRevision?: string | number | null; idempotencyKey?: string };

async function editResults(): Promise<void> {
  const u = { content: 'new' };
  const admitted: SaveReceipt = await client.memories.update('n', u, { expectedRevision: 1 });
  const admittedKeyed: SaveReceipt = await client.memories.update('n', u, { expectedRevision: '2', idempotencyKey: 'k' });
  const admittedCore: CoreReceipt = await core.memories.update('n', u, { expectedRevision: 0 });
  // the README form: a revision read off an earlier receipt
  const earlier = await client.memories.create({ content: 'x' });
  const { revision } = earlier;
  if (typeof revision === 'string' || typeof revision === 'number') {
    const chained: SaveReceipt = await client.memories.update('n', u, { expectedRevision: revision });
    void chained;
  }
  void admitted; void admittedKeyed; void admittedCore;

  const plain = await client.memories.update('n', u);
  const empty = await client.memories.update('n', u, {});
  const cleared = await client.memories.update('n', u, { expectedRevision: null });
  const omitted = await core.memories.update('n', u, { expectedRevision: undefined });
  const legacy: [Same<typeof plain, Legacy>, Same<typeof empty, Legacy>, Same<typeof cleared, Legacy>,
    Same<typeof omitted, Legacy>] = [true, true, true, true];

  const either = await client.memories.update('n', u, { expectedRevision: maybeRevision });
  const passedThrough = await core.memories.update('n', u, optionsFromElsewhere);
  const unknownArm: [Same<typeof either, SaveReceipt | Legacy>, Same<typeof passedThrough, CoreReceipt | Legacy>] =
    [true, true];
  void legacy; void unknownArm;
}
void editResults;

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

// DEMO-1204-ASK-RELATED-LISTS-1: the four related-list fields are absent on Lite and older servers, so an older saved ask
// result (no such keys) must still be assignable to the public ask result type.
type AskResult = Awaited<ReturnType<MemoryAPI['ask']>>;
declare const olderSavedAsk: Omit<AskResult, 'answer_lead' | 'related_decisions' | 'related_notes' | 'answer_notice'>;
export const restoredAsk: AskResult = olderSavedAsk;

// IMPORT-CARRY-LOOSENED-SETTINGS-1: a TS caller can pass carryLoosenedSettings to importOkf, and may omit it.
export const importWithCarry = (a: Uint8Array) => client.importOkf(a, { carryLoosenedSettings: true });
export const importWithoutCarry = (a: Uint8Array) => client.importOkf(a);

// EXPORT-IMPORT-FILTERS-1: both directions take the same typed filters.
export const exportDecisions = () => client.exportOkf({ filters: { kinds: ['decision'], from_date: '2026-11-01' } });
export const importRed = (a: Uint8Array) => client.importOkf(a, { filters: { tags: 'red', withheld_fields: 'leave_out' } });

// BUG-SERVICE-IMPORT-BRINGS-BACK-DELETED-1: a TS caller can ask for deleted notes back and read what was left out.
export const importRestoring = async (a: Uint8Array): Promise<number> => {
  const answer = await client.importOkf(a, { restoreDeleted: true });
  return 'deleted_here' in answer ? answer.deleted_here?.left_out ?? 0 : 0;
};

// AUDIT-LOG-FU-CLIENT-1: the public audit API is declared (N3), and a misspelled option is reported (N4).
const auditPage: Promise<{ events: object[]; next_cursor: string | null }> = client.audit.listEvents('ws', { kinds: ['memory.create'], limit: 5 });
const auditCode: string | null = client.audit.errorCode(new APIError('x', 402));
// @ts-expect-error misspelled option
void client.audit.listEvents('ws', { limitt: 5 });
void auditPage; void auditCode;

// BUG-SDK-JS-RELEASE-REVIEW-2028-1: a named delete result has checked fields, and create options may carry `wait`.
import type { MemoryCreateParams, MemoryDeleteResult } from '@smartmemory/sdk-js';
import type { MemoryDeleteResult as CoreDeleteResult } from '@smartmemory/sdk-js/core';
export async function namedDelete(): Promise<CoreDeleteResult> {
  const deleted: MemoryDeleteResult = await client.memories.delete('mem_1');
  const left: string[] = deleted.erasure_pending ?? [];
  const kept: 'other_author' | 'still_used' | 'no_right' | 'not_checked' | undefined = deleted.source_note_kept;
  // @ts-expect-error status is a string
  const wrong: number = deleted.status;
  void left; void kept; void wrong; void deleted.some_newer_field;
  return deleted;
}
type CreateWait = NonNullable<Parameters<MemoryAPI['create']>[0]['wait']>;
const waitSame: [CreateWait, NonNullable<MemoryCreateParams['wait']>] extends
  [NonNullable<MemoryCreateParams['wait']>, CreateWait] ? true : false = true;
export const createParams: MemoryCreateParams = { content: 'x', wait: 'extracted' };
// @ts-expect-error not a wait choice
export const badWait: MemoryCreateParams = { content: 'x', wait: 'soon' };
void waitSame;
