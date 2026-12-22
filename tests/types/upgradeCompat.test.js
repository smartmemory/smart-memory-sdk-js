// @vitest-environment node
// SDK-JS-NODE-CALLER-1 fix r3 (delta M1): the root and core declarations keep what a 2.0.11 TypeScript consumer
// inferred. The published 2.0.11 (gitHead 0b07f704) is rebuilt from git, the candidate from this tree; the strict
// Node16 upgrade consumers in tests/types/compat/ must compile against both, and the member census must find no
// 2.0.11 member missing or turned `any`, and no 2.0.11 parameter type may be narrowed (fix r4). Notes 9-11 and 12 in units/SDK-JS-NODE-CALLER-1/real-use-notes.md.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { check } from './compat/check.mjs';
import { census, regressions } from './compat/census.mjs';
import { narrowed } from './compat/assignability.mjs';
import { stale } from '../../scripts/build-types.mjs';

const BASE_SHA = '0b07f704fa926741ad7a2a1de9094f0ad41668c0';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const vite = path.join(repo, 'node_modules', '.bin', 'vite');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sdk-upgrade-'));
const baseDir = path.join(work, 'base');
const candDir = path.join(work, 'cand');
const UPGRADE = ['upgrade-root.ts', 'upgrade-core.ts', 'upgrade-null.ts', 'upgrade-delete.ts'];

function baselineAvailable() {
  try {
    execFileSync('git', ['cat-file', '-e', `${BASE_SHA}^{commit}`], { cwd: repo, stdio: 'ignore' });
    return true;
  } catch {
    console.warn(`WARNING: 2.0.11 commit ${BASE_SHA} is not in this clone; the 2.0.11 legs are skipped (fetch it to run them)`);
    return false;
  }
}
const hasBase = baselineAvailable();

beforeAll(() => {
  // Candidate: a fresh build of this tree with its manifest and declarations, as npm would install it.
  execFileSync(vite, ['build', '--outDir', path.join(candDir, 'dist'), '--emptyOutDir', '--logLevel', 'error'], { cwd: repo });
  fs.copyFileSync(path.join(repo, 'package.json'), path.join(candDir, 'package.json'));
  fs.cpSync(path.join(repo, 'types'), path.join(candDir, 'types'), { recursive: true });
  if (!hasBase) return;
  fs.mkdirSync(baseDir);
  const tar = execFileSync('git', ['archive', BASE_SHA], { cwd: repo, maxBuffer: 1 << 28 });
  execFileSync('tar', ['-x', '-C', baseDir], { input: tar });
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(baseDir, 'node_modules'));
  execFileSync(vite, ['build', '--logLevel', 'error'], { cwd: baseDir });
}, 180_000);

afterAll(() => fs.rmSync(work, { recursive: true, force: true }));

describe('2.0.11 typed consumers upgrade to the candidate', () => {
  it('types/gen matches a fresh generation from src', () => {
    expect(stale()).toEqual([]);
  }, 60_000);

  it.skipIf(!hasBase)('the upgrade consumers compile against the rebuilt 2.0.11', () => {
    expect(check(baseDir, UPGRADE)).toEqual([]);
  }, 120_000);

  it('the upgrade consumers, the added members and the policy consumer compile against the candidate', () => {
    expect(check(candDir, [...UPGRADE, 'additions.ts', '../consumer.ts'])).toEqual([]);
  }, 120_000);

  // BUG-SDK-JS-UPDATE-RECEIPT-TYPE-1 fix r1: the same consumers with exactOptionalPropertyTypes.
  const EXACT = { exactOptionalPropertyTypes: true };

  it.skipIf(!hasBase)('the upgrade consumers compile against 2.0.11 with exactOptionalPropertyTypes', () => {
    expect(check(baseDir, UPGRADE, EXACT)).toEqual([]);
  }, 120_000);

  it('the upgrade consumers, added members and policy consumer compile against the candidate with exactOptionalPropertyTypes', () => {
    expect(check(candDir, [...UPGRADE, 'additions.ts', '../consumer.ts'], EXACT)).toEqual([]);
  }, 120_000);

  it('the consumers are not vacuous: the added members do not compile against 2.0.11', () => {
    if (!hasBase) return;
    const diags = check(baseDir, ['additions.ts']);
    expect(diags.some((d) => d.includes("Property 'code' does not exist"))).toBe(true);
  }, 120_000);

  it.skipIf(!hasBase)('no 2.0.11 member of root or core is missing or turned any', () => {
    const base = census(baseDir);
    const cand = census(candDir);
    expect(base.size).toBeGreaterThan(2000);
    expect(regressions(base, cand)).toEqual([]);
  }, 180_000);

  // fix r4 (delta 3 M1): the census does not see a parameter type that got narrower; this leg does, in one program
  // holding both builds (6855a14 gave 20 rows here: the seven nullable arguments on root and core, and supersede).
  it.skipIf(!hasBase)('no 2.0.11 parameter of root or core is narrowed (assignability)', () => {
    expect(narrowed(baseDir, candDir)).toEqual([]);
  }, 180_000);
});
