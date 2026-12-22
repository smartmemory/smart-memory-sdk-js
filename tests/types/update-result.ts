// BUG-SDK-JS-UPDATE-RECEIPT-TYPE-1: the answer of `update` for every kind of patch and revision, compiled under strict,
// under strict with exactOptionalPropertyTypes and without strictNullChecks (the three tsconfig.update-*.json files).
import { MemoryAPI, SaveReceipt } from '@smartmemory/sdk-js';
import type { HeldForReviewResult } from '@smartmemory/sdk-js';
import { MemoryAPI as CoreMemoryAPI, SaveReceipt as CoreReceipt } from '@smartmemory/sdk-js/core';

type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type L = Promise<Record<string, any> | HeldForReviewResult>;
type R = Promise<SaveReceipt>;
type U = Promise<SaveReceipt | Record<string, any> | HeldForReviewResult>;
/** `U` under both strict modes; without strictNullChecks `number | undefined` is just `number`, so `R`. */
type UR = undefined extends string ? R : U;

declare const m: MemoryAPI;
declare const core: CoreMemoryAPI;
declare const receipt: SaveReceipt;
declare const num: number;
declare const str: string;
declare const either: string | number;
declare const maybe: number | undefined;
declare const optional: { expectedRevision?: number };
declare const unknownRevision: unknown;
declare const key: string | undefined;
const extracted = { expectedRevision: receipt.revision };

interface Patch { content: string }
declare const variable: { content: string };
declare const named: Patch;
declare const frozen: Readonly<Patch>;
declare const partial: Partial<Patch>;
declare const wide: { content: string; other: number };
declare const text: string;

// ordinary patch: inline
const inlineOmitted = m.update('n', { content: 'x' });
const inlineUndef = m.update('n', { content: 'x' }, { expectedRevision: undefined });
const inlineNull = m.update('n', { content: 'x' }, { expectedRevision: null });
const inlineZero = m.update('n', { content: 'x' }, { expectedRevision: 0 });
const inlineStr = m.update('n', { content: 'x' }, { expectedRevision: '2', idempotencyKey: key });
const inlineAny = m.update('n', { content: 'x' }, { expectedRevision: receipt.revision });
const inlineExtracted = m.update('n', { content: 'x' }, extracted);
const inlineMaybe = m.update('n', { content: 'x' }, { expectedRevision: maybe });
const inlineOptional = m.update('n', { content: 'x' }, optional);
export const inlineAnswers: [
  Same<typeof inlineOmitted, L>,
  Same<typeof inlineUndef, L>,
  Same<typeof inlineNull, L>,
  Same<typeof inlineZero, R>,
  Same<typeof inlineStr, R>,
  Same<typeof inlineAny, L>,
  Same<typeof inlineExtracted, L>,
  Same<typeof inlineMaybe, UR>,
  Same<typeof inlineOptional, U>,
] = [true, true, true, true, true, true, true, true, true];

// ordinary patch: empty
const emptyOmitted = m.update('n', {});
const emptyUndef = m.update('n', {}, { expectedRevision: undefined });
const emptyNull = m.update('n', {}, { expectedRevision: null });
const emptyZero = m.update('n', {}, { expectedRevision: 0 });
const emptyStr = m.update('n', {}, { expectedRevision: '2', idempotencyKey: key });
const emptyAny = m.update('n', {}, { expectedRevision: receipt.revision });
const emptyExtracted = m.update('n', {}, extracted);
const emptyMaybe = m.update('n', {}, { expectedRevision: maybe });
const emptyOptional = m.update('n', {}, optional);
export const emptyAnswers: [
  Same<typeof emptyOmitted, L>,
  Same<typeof emptyUndef, L>,
  Same<typeof emptyNull, L>,
  Same<typeof emptyZero, R>,
  Same<typeof emptyStr, R>,
  Same<typeof emptyAny, L>,
  Same<typeof emptyExtracted, L>,
  Same<typeof emptyMaybe, UR>,
  Same<typeof emptyOptional, U>,
] = [true, true, true, true, true, true, true, true, true];

// ordinary patch: variable
const variableOmitted = m.update('n', variable);
const variableUndef = m.update('n', variable, { expectedRevision: undefined });
const variableNull = m.update('n', variable, { expectedRevision: null });
const variableZero = m.update('n', variable, { expectedRevision: 0 });
const variableStr = m.update('n', variable, { expectedRevision: '2', idempotencyKey: key });
const variableAny = m.update('n', variable, { expectedRevision: receipt.revision });
const variableExtracted = m.update('n', variable, extracted);
const variableMaybe = m.update('n', variable, { expectedRevision: maybe });
const variableOptional = m.update('n', variable, optional);
export const variableAnswers: [
  Same<typeof variableOmitted, L>,
  Same<typeof variableUndef, L>,
  Same<typeof variableNull, L>,
  Same<typeof variableZero, R>,
  Same<typeof variableStr, R>,
  Same<typeof variableAny, L>,
  Same<typeof variableExtracted, L>,
  Same<typeof variableMaybe, UR>,
  Same<typeof variableOptional, U>,
] = [true, true, true, true, true, true, true, true, true];

// ordinary patch: named
const namedOmitted = m.update('n', named);
const namedUndef = m.update('n', named, { expectedRevision: undefined });
const namedNull = m.update('n', named, { expectedRevision: null });
const namedZero = m.update('n', named, { expectedRevision: 0 });
const namedStr = m.update('n', named, { expectedRevision: '2', idempotencyKey: key });
const namedAny = m.update('n', named, { expectedRevision: receipt.revision });
const namedExtracted = m.update('n', named, extracted);
const namedMaybe = m.update('n', named, { expectedRevision: maybe });
const namedOptional = m.update('n', named, optional);
export const namedAnswers: [
  Same<typeof namedOmitted, L>,
  Same<typeof namedUndef, L>,
  Same<typeof namedNull, L>,
  Same<typeof namedZero, R>,
  Same<typeof namedStr, R>,
  Same<typeof namedAny, L>,
  Same<typeof namedExtracted, L>,
  Same<typeof namedMaybe, UR>,
  Same<typeof namedOptional, U>,
] = [true, true, true, true, true, true, true, true, true];

// ordinary patch: spread
const spreadOmitted = m.update('n', { ...named });
const spreadUndef = m.update('n', { ...named }, { expectedRevision: undefined });
const spreadNull = m.update('n', { ...named }, { expectedRevision: null });
const spreadZero = m.update('n', { ...named }, { expectedRevision: 0 });
const spreadStr = m.update('n', { ...named }, { expectedRevision: '2', idempotencyKey: key });
const spreadAny = m.update('n', { ...named }, { expectedRevision: receipt.revision });
const spreadExtracted = m.update('n', { ...named }, extracted);
const spreadMaybe = m.update('n', { ...named }, { expectedRevision: maybe });
const spreadOptional = m.update('n', { ...named }, optional);
export const spreadAnswers: [
  Same<typeof spreadOmitted, L>,
  Same<typeof spreadUndef, L>,
  Same<typeof spreadNull, L>,
  Same<typeof spreadZero, R>,
  Same<typeof spreadStr, R>,
  Same<typeof spreadAny, L>,
  Same<typeof spreadExtracted, L>,
  Same<typeof spreadMaybe, UR>,
  Same<typeof spreadOptional, U>,
] = [true, true, true, true, true, true, true, true, true];

// ordinary patch: frozen
const frozenOmitted = m.update('n', frozen);
const frozenUndef = m.update('n', frozen, { expectedRevision: undefined });
const frozenNull = m.update('n', frozen, { expectedRevision: null });
const frozenZero = m.update('n', frozen, { expectedRevision: 0 });
const frozenStr = m.update('n', frozen, { expectedRevision: '2', idempotencyKey: key });
const frozenAny = m.update('n', frozen, { expectedRevision: receipt.revision });
const frozenExtracted = m.update('n', frozen, extracted);
const frozenMaybe = m.update('n', frozen, { expectedRevision: maybe });
const frozenOptional = m.update('n', frozen, optional);
export const frozenAnswers: [
  Same<typeof frozenOmitted, L>,
  Same<typeof frozenUndef, L>,
  Same<typeof frozenNull, L>,
  Same<typeof frozenZero, R>,
  Same<typeof frozenStr, R>,
  Same<typeof frozenAny, L>,
  Same<typeof frozenExtracted, L>,
  Same<typeof frozenMaybe, UR>,
  Same<typeof frozenOptional, U>,
] = [true, true, true, true, true, true, true, true, true];

// ordinary patch: partial
const partialOmitted = m.update('n', partial);
const partialUndef = m.update('n', partial, { expectedRevision: undefined });
const partialNull = m.update('n', partial, { expectedRevision: null });
const partialZero = m.update('n', partial, { expectedRevision: 0 });
const partialStr = m.update('n', partial, { expectedRevision: '2', idempotencyKey: key });
const partialAny = m.update('n', partial, { expectedRevision: receipt.revision });
const partialExtracted = m.update('n', partial, extracted);
const partialMaybe = m.update('n', partial, { expectedRevision: maybe });
const partialOptional = m.update('n', partial, optional);
export const partialAnswers: [
  Same<typeof partialOmitted, L>,
  Same<typeof partialUndef, L>,
  Same<typeof partialNull, L>,
  Same<typeof partialZero, R>,
  Same<typeof partialStr, R>,
  Same<typeof partialAny, L>,
  Same<typeof partialExtracted, L>,
  Same<typeof partialMaybe, UR>,
  Same<typeof partialOptional, U>,
] = [true, true, true, true, true, true, true, true, true];

// a variable or spread with a field `update` does not name
const wideOmitted = m.update('n', wide);
const wideUndef = m.update('n', wide, { expectedRevision: undefined });
const wideNull = m.update('n', wide, { expectedRevision: null });
const wideNum = m.update('n', wide, { expectedRevision: num });
const wideStr = m.update('n', wide, { expectedRevision: str });
const wideEither = m.update('n', wide, { expectedRevision: either });
const wideAny = m.update('n', wide, { expectedRevision: receipt.revision });
const wideExtracted = m.update('n', wide, extracted);
const wideSpreadOmitted = m.update('n', { ...wide });
const wideSpreadUndef = m.update('n', { ...wide }, { expectedRevision: undefined });
const wideSpreadNull = m.update('n', { ...wide }, { expectedRevision: null });
const wideSpreadNum = m.update('n', { ...wide }, { expectedRevision: num });
const wideSpreadStr = m.update('n', { ...wide }, { expectedRevision: str });
const wideSpreadEither = m.update('n', { ...wide }, { expectedRevision: either });
const wideSpreadAny = m.update('n', { ...wide }, { expectedRevision: receipt.revision });
const wideSpreadExtracted = m.update('n', { ...wide }, extracted);
export const wideAnswers: [
  Same<typeof wideOmitted, L>,
  Same<typeof wideUndef, L>,
  Same<typeof wideNull, L>,
  Same<typeof wideNum, R>,
  Same<typeof wideStr, R>,
  Same<typeof wideEither, R>,
  Same<typeof wideAny, L>,
  Same<typeof wideExtracted, L>,
  Same<typeof wideSpreadOmitted, L>,
  Same<typeof wideSpreadUndef, L>,
  Same<typeof wideSpreadNull, L>,
  Same<typeof wideSpreadNum, R>,
  Same<typeof wideSpreadStr, R>,
  Same<typeof wideSpreadEither, R>,
  Same<typeof wideSpreadAny, L>,
  Same<typeof wideSpreadExtracted, L>,
] = [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true];

// the core entry
const coreOmitted = core.update('n', variable);
const coreOne = core.update('n', variable, { expectedRevision: 1 });
const coreAny = core.update('n', variable, extracted);
export const coreAnswers: [
  Same<typeof coreOmitted, L>,
  Same<typeof coreOne, Promise<CoreReceipt>>,
  Same<typeof coreAny, L>,
] = [true, true, true];

// a patch that is not an object of update fields is refused
// @ts-expect-error text is not a patch
void m.update('n', text);
// @ts-expect-error text is not a patch
void m.update('n', text, { expectedRevision: undefined });
// @ts-expect-error text is not a patch
void m.update('n', text, { expectedRevision: null });
// @ts-expect-error text is not a patch
void m.update('n', text, { expectedRevision: 1 });
// @ts-expect-error text is not a patch
void m.update('n', text, { expectedRevision: '2' });
// @ts-expect-error a string literal is not a patch
void m.update('n', 'updated');
// @ts-expect-error a string literal is not a patch
void m.update('n', 'updated', { expectedRevision: undefined });
// @ts-expect-error a string literal is not a patch
void m.update('n', 'updated', { expectedRevision: null });
// @ts-expect-error a string literal is not a patch
void m.update('n', 'updated', { expectedRevision: 1 });
// @ts-expect-error a string literal is not a patch
void m.update('n', 'updated', { expectedRevision: '2' });
// @ts-expect-error a number is not a patch
void m.update('n', 42);
// @ts-expect-error a number is not a patch
void m.update('n', 42, { expectedRevision: undefined });
// @ts-expect-error a number is not a patch
void m.update('n', 42, { expectedRevision: null });
// @ts-expect-error a number is not a patch
void m.update('n', 42, { expectedRevision: 1 });
// @ts-expect-error a number is not a patch
void m.update('n', 42, { expectedRevision: '2' });
// @ts-expect-error false is not a patch
void m.update('n', false);
// @ts-expect-error false is not a patch
void m.update('n', false, { expectedRevision: undefined });
// @ts-expect-error false is not a patch
void m.update('n', false, { expectedRevision: null });
// @ts-expect-error false is not a patch
void m.update('n', false, { expectedRevision: 1 });
// @ts-expect-error false is not a patch
void m.update('n', false, { expectedRevision: '2' });
// @ts-expect-error an array is not a patch
void m.update('n', []);
// @ts-expect-error an array is not a patch
void m.update('n', [], { expectedRevision: undefined });
// @ts-expect-error an array is not a patch
void m.update('n', [], { expectedRevision: null });
// @ts-expect-error an array is not a patch
void m.update('n', [], { expectedRevision: 1 });
// @ts-expect-error an array is not a patch
void m.update('n', [], { expectedRevision: '2' });

// an unnamed field in a literal, and a misspelled option, are refused
// @ts-expect-error not an update field
void m.update('n', { content: 'x', other: 1 });
// @ts-expect-error not an update field
void m.update('n', { content: 'x', other: 1 }, { expectedRevision: undefined });
// @ts-expect-error not an update field
void m.update('n', { content: 'x', other: 1 }, { expectedRevision: 1 });
// @ts-expect-error not an update field
void m.update('n', { content: 'x', other: 1 }, extracted);
// @ts-expect-error not an update field
void m.update('n', { ...named, other: 1 });
// @ts-expect-error not an update field
void m.update('n', { ...named, other: 1 }, { expectedRevision: undefined });
// @ts-expect-error not an update field
void m.update('n', { ...named, other: 1 }, { expectedRevision: 1 });
// @ts-expect-error not an update field
void m.update('n', { ...named, other: 1 }, extracted);
// @ts-expect-error not an update field
void m.update('n', { content: 'x', contnet: 'y' });
// @ts-expect-error not an update field
void m.update('n', { content: 'x', contnet: 'y' }, { expectedRevision: undefined });
// @ts-expect-error not an update field
void m.update('n', { content: 'x', contnet: 'y' }, { expectedRevision: 1 });
// @ts-expect-error not an update field
void m.update('n', { content: 'x', contnet: 'y' }, extracted);
// @ts-expect-error misspelled option
void m.update('n', variable, { expectedRevisio: 1 });
// @ts-expect-error misspelled option
void m.update('n', variable, { expectedRevision: 1, idempotencyKy: 'k' });

// only a string, number, null or undefined is a revision
// @ts-expect-error a boolean is not a revision
void m.update('n', variable, { expectedRevision: true });
// @ts-expect-error unknown is not a revision
void m.update('n', variable, { expectedRevision: unknownRevision });

// every optional field takes an explicit or forwarded undefined
declare const content: string | undefined;
declare const bag: Object | undefined;
declare const mode: 'merge' | 'replace' | undefined;
void m.update('n', { content, metadata: bag, properties: bag, write_mode: mode }, { expectedRevision: maybe, idempotencyKey: key });
void m.update('n', { content: undefined, metadata: undefined }, { idempotencyKey: undefined });
