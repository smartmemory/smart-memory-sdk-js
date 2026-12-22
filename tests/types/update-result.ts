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
declare const anyRevision: any;
declare const unknownRevision: unknown;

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
  // A revision read off a receipt is `any`: it stays a receipt although the nullish signature comes first.
  const read: SaveReceipt = await m.update('n', {}, { expectedRevision: anyRevision });
  const chained: SaveReceipt = await m.update('n', {}, { expectedRevision: byNumber.revision, idempotencyKey: key });
  const coreRead: CoreReceipt = await core.update('n', {}, { expectedRevision: anyRevision });
  void legacy; void byNumber; void byString; void byCore; void read; void chained; void coreRead;
}
void nullishRevisions;

// An update object held in a variable resolves the same way as a literal one.
declare const fields: { content: string };
declare const wide: { content: string; other: number };
async function variableUpdates(): Promise<void> {
  const plain = await m.update('n', fields);
  const omitted = await m.update('n', fields, { expectedRevision: undefined });
  const cleared = await core.update('n', fields, { expectedRevision: null, idempotencyKey: key });
  const legacy: [Same<typeof plain, Legacy>, Same<typeof omitted, Legacy>, Same<typeof cleared, Legacy>] = [true, true, true];
  const read: SaveReceipt = await m.update('n', fields, { expectedRevision: anyRevision });
  const numbered: CoreReceipt = await core.update('n', fields, { expectedRevision: 1 });
  void legacy; void read; void numbered;
}
void variableUpdates;
// A variable with a field `update` does not name is accepted, as before.
void m.update('n', wide);
void m.update('n', wide, { expectedRevision: anyRevision });
void m.update('n', wide, { expectedRevision: rev });

// A misspelled field in a literal is still refused.
// @ts-expect-error contnet is not an update field
void m.update('n', { content: 'x', contnet: 'y' });
// @ts-expect-error contnet is not an update field
void m.update('n', { content: 'x', contnet: 'y' }, { expectedRevision: anyRevision });

// Only `any` takes that route: other types are still refused.
// @ts-expect-error a boolean is not a revision
void m.update('n', {}, { expectedRevision: true });
// @ts-expect-error unknown is not a revision
void m.update('n', {}, { expectedRevision: unknownRevision });
