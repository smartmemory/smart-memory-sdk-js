// BUG-SDK-JS-UPDATE-RECEIPT-TYPE-1 fix r1: calls to `update` that must compile under strict, under strict with
// exactOptionalPropertyTypes and without strictNullChecks (the three tsconfig.update-*.json files).
import { MemoryAPI, SaveReceipt } from '@smartmemory/sdk-js';
import type { HeldForReviewResult } from '@smartmemory/sdk-js';
import { MemoryAPI as CoreMemoryAPI, SaveReceipt as CoreReceipt } from '@smartmemory/sdk-js/core';

type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Legacy = Record<string, any> | HeldForReviewResult;

declare const m: MemoryAPI;
declare const core: CoreMemoryAPI;
declare const text: string | undefined;
declare const bag: Object | undefined;
declare const mode: 'merge' | 'replace' | undefined;
declare const key: string | undefined;
declare const rev: number | undefined;

// M1: an optional field takes an explicit or forwarded undefined, as it did before the overloads.
void m.update('n', { content: 'x', metadata: undefined });
void m.update('n', { content: text, metadata: bag, properties: bag, write_mode: mode });
void m.update('n', {}, { idempotencyKey: key });
void m.update('n', {}, { expectedRevision: undefined });
void m.update('n', {}, { expectedRevision: rev });
void m.update('n', {}, { expectedRevision: undefined, idempotencyKey: key });
void m.update('n', {}, { expectedRevision: null, idempotencyKey: key });
void m.update('n', {}, { expectedRevision: 1, idempotencyKey: key });
void core.update('n', { content: text, metadata: undefined }, { expectedRevision: rev, idempotencyKey: key });

// M2: a literal undefined or null revision is the held-or-applied answer, never a receipt.
async function nullishRevisions(): Promise<void> {
  const omitted = await m.update('n', {}, { expectedRevision: undefined });
  const cleared = await m.update('n', {}, { expectedRevision: null });
  const coreOmitted = await core.update('n', {}, { expectedRevision: undefined });
  const coreCleared = await core.update('n', {}, { expectedRevision: null });
  const legacy: [Same<typeof omitted, Legacy>, Same<typeof cleared, Legacy>, Same<typeof coreOmitted, Legacy>,
    Same<typeof coreCleared, Legacy>] = [true, true, true, true];
  // @ts-expect-error no receipt without a revision
  void m.update('n', {}, { expectedRevision: undefined }).then((r) => r.toJSON());
  // @ts-expect-error no receipt without a revision
  void m.update('n', {}, { expectedRevision: null }).then((r) => r.toJSON());

  // A number or string revision is still a receipt.
  const byNumber: SaveReceipt = await m.update('n', {}, { expectedRevision: 0 });
  const byString: SaveReceipt = await m.update('n', {}, { expectedRevision: '2', idempotencyKey: key });
  const byCore: CoreReceipt = await core.update('n', {}, { expectedRevision: 1 });
  void legacy; void byNumber; void byString; void byCore;
}
void nullishRevisions;
