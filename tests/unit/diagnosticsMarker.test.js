/**
 * Public-entry marker census (SDK-JS-NODE-CALLER-1 fix r2): every leak row of the delta review, the redesign
 * eval's E1-E3 and the rows fix r2 added, driven through the public root, fetch and progress entries. The inert
 * marker must appear nowhere in the thrown message, stack, detail, cause, own properties or console output.
 */
import { describe, it, expect } from 'vitest';
import * as root from '../../src/index.js';
import * as fetchEntry from '../../src/fetch/index.js';
import * as progress from '../../src/progress.ts';
import { census } from '../probes/markerRows.mjs';

describe('no credential in any diagnostic, public entry x leak row', () => {
  it('every row is clean', async () => {
    const results = await census({ root, fetch: fetchEntry, progress });
    expect(results.length).toBeGreaterThanOrEqual(13);
    expect(results.filter(r => r.leaks.length)).toEqual([]);
  }, 20000);
});
