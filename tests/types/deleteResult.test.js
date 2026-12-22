// @vitest-environment node
// BUG-SDK-JS-RELEASE-REVIEW-2028-1 (review M2): a 2.0.23 consumer of `memories.delete` compiles against these
// declarations. Needs no build: both entries it imports resolve to `types/` alone. `upgradeCompat.test.js` compiles the
// same file against the full package.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { check } from './compat/check.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

it.each([['strict', {}], ['exactOptionalPropertyTypes', { exactOptionalPropertyTypes: true }]])(
  'code that reads a delete result still compiles (%s)', (_name, options) => {
    expect(check(repo, ['upgrade-delete.ts'], options)).toEqual([]);
  }, 60_000);
