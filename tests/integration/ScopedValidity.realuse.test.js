// @vitest-environment node
// Golden rows of SM-SCOPED-VALIDITY-1 against a live local service on throwaway stores. The release real-use run sets
// SCOPED_VALIDITY_SERVICE_URL, _FIXTURES, _HEADERS, _FOREIGN_HEADERS and _WORKSPACE_HEADERS and requires every row to
// pass (smart-memory-ops/units/SDK-JS-2-0-28-PUBLISH/realuse_extra.py). Without the URL the group skips with a visible
// reason. The pure serialization cases are in tests/unit/api/ScopedValidity.test.js.
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { MemoryAPI } from '../../src/api/MemoryAPI.js';
import { DecisionAPI } from '../../src/api/DecisionAPI.js';
import { BaseAPI } from '../../src/api/BaseAPI.js';
import { DecisionHistoryProtectedError } from '../../src/errors/APIError.js';

// The contract pins, from the one file the docs' pin scanner reads.
const pinned = readFileSync(new URL('../unit/api/ScopedValidity.test.js', import.meta.url), 'utf8');
const pin = {
  version: Number(pinned.match(/^SCOPED_VALIDITY_VERSION = (\d+);$/m)[1]),
  digest: pinned.match(/^FIXTURES_DIGEST = "([0-9a-f]{64})";$/m)[1],
};
const at = new Date('2026-02-08T00:00:00Z');

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}

const live = Boolean(process.env.SCOPED_VALIDITY_SERVICE_URL);
const skipReason = 'SKIPPED ScopedValidity golden rows: SCOPED_VALIDITY_SERVICE_URL is not set (no local service run)';
it.skipIf(live)(skipReason, ({ skip }) => { console.warn(skipReason); skip(skipReason); });

describe.skipIf(!live)('real local service golden', { timeout: 30000 }, () => {
  let memory, decisions, foreign, otherWorkspace, base, fixture;
  const ids = {};
  beforeAll(() => {
    const url = process.env.SCOPED_VALIDITY_SERVICE_URL;
    fixture = JSON.parse(readFileSync(process.env.SCOPED_VALIDITY_FIXTURES, 'utf8'));
    expect(fixture.version).toBe(pin.version);
    expect(createHash('sha256').update(canonical(fixture)).digest('hex')).toBe(pin.digest);
    const client = headers => new BaseAPI({ apiBaseUrl: url, getAuthHeaders: (extra = {}) => ({ ...extra, ...headers }), getRequestOptions: o => o });
    base = client(JSON.parse(process.env.SCOPED_VALIDITY_HEADERS));
    memory = new MemoryAPI(base);
    decisions = new DecisionAPI(base);
    foreign = new DecisionAPI(client(JSON.parse(process.env.SCOPED_VALIDITY_FOREIGN_HEADERS)));
    otherWorkspace = new DecisionAPI(client(JSON.parse(process.env.SCOPED_VALIDITY_WORKSPACE_HEADERS)));
  });
  const opts = (site, validAt = at) => ({ ...(site ? { businessScope: { site } } : {}), validAt });
  it('G01-G05 creates one rollout and resolves every canonical boundary', async () => {
    ids.v1 = (await decisions.create({ content: fixture.versions[0].content, scopeGoLives: fixture.versions[0].scope_go_lives })).decision_id;
    const receipt = await decisions.supersede(ids.v1, { new_content: fixture.versions[1].content, reason: 'test_scoped_u10 rollout', scopeGoLives: fixture.versions[1].scope_go_lives });
    expect(receipt.status).toBe('scheduled');
    ids.v2 = receipt.new_item_id;
    expect(receipt.scope_go_lives).toHaveLength(2);
    for (const row of fixture.queries) {
      const found = await decisions.get(ids.v2, opts(row.site, row.valid_at));
      expect(found.decision_id, JSON.stringify(row)).toBe(ids[row.expected]);
      expect(found.content).toBe(fixture.versions.find(v => v.id === row.expected).content);
    }
  });
  it('G06 top-one search uses predecessor content and all decision read surfaces agree', async () => {
    for (const [site, version] of [['A', 'v2'], ['B', 'v1'], [null, 'v1']]) {
      const found = await memory.search(fixture.versions[1].content, { topK: 1, memoryType: 'decision', ...opts(site) });
      expect(found.results.map(r => r.item_id)).toEqual([ids[version]]);
      expect(found.results[0].content).toBe(fixture.versions.find(v => v.id === version).content);
      expect((await decisions.list(opts(site))).decisions.map(d => d.decision_id)).toEqual([ids[version]]);
      expect((await decisions.search('CRF guidance', 20, opts(site))).decisions.map(d => d.decision_id)).toEqual([ids[version]]);
      expect((await decisions.getProvenance(ids.v1, opts(site))).decision.decision_id).toBe(ids[version]);
    }
  });
  it('G07 same business keys cannot cross tenants or workspaces', async () => {
    for (const client of [foreign, otherWorkspace]) {
      const own = await client.create({ content: 'test_scoped_u10 foreign CRF', scopeGoLives: fixture.versions[0].scope_go_lives });
      expect((await client.get(own.decision_id, opts('A'))).decision_id).toBe(own.decision_id);
      await expect(client.get(ids.v1, opts('A'))).rejects.toMatchObject({ status: 404 });
      expect((await client.list(opts('A'))).decisions.map(d => d.decision_id)).toEqual([own.decision_id]);
    }
  });
  it('G11 invalid schedules and conflicts preserve typed status/detail', async () => {
    for (const schedule of [[], fixture.versions[1].scope_go_lives.concat(fixture.versions[1].scope_go_lives), [{ scope: { country: 'US' }, valid_from: at }]]) {
      await expect(decisions.supersede(ids.v1, { new_content: 'rejected', reason: 'invalid', scopeGoLives: schedule }))
        .rejects.toMatchObject({ name: 'APIError', status: 400, detail: { detail: { code: 'invalid_scoped_validity' } } });
    }
    await expect(decisions.supersede(ids.v1, { new_content: 'conflict', reason: 'conflict', scopeGoLives: [{ scope: { site: 'A' }, valid_from: at }] }))
      .rejects.toMatchObject({ status: 409, detail: { detail: { code: 'scoped_validity_conflict' } } });
  });
  it('G16 missing date uses now and invalid qualifiers refuse even an empty query', async () => {
    expect((await decisions.get(ids.v1, { businessScope: { site: 'A' } })).decision_id).toBe(ids.v2);
    for (const options of [{ businessScope: { country: 'US' } }, { validAt: 'bad' }, { ...opts('A'), includeSuperseded: true }]) {
      await expect(memory.search('', options)).rejects.toMatchObject({ status: 400, detail: { detail: { code: 'invalid_scoped_validity' } } });
    }
  });
  it('both generic replacement forms return scheduled receipts and resolve through search', async () => {
    const schedule = fixture.versions[1].scope_go_lives.map(entry => ({ ...entry, valid_from: entry.valid_from.replace('2026', '2029') }));
    for (const mode of ['create', 'link']) {
      const old = await base.post('/memory/add', { content: `test_scoped_u10 ${mode} original`, memory_type: 'semantic', use_pipeline: false });
      const oldId = old.id || old.item_id;
      let receipt;
      if (mode === 'create') receipt = await memory.supersede(oldId, { content: `test_scoped_u10 ${mode} amendment`, memoryType: 'semantic', reason: 'rollout', scopeGoLives: schedule });
      else {
        const next = await base.post('/memory/add', { content: `test_scoped_u10 ${mode} amendment`, memory_type: 'semantic', use_pipeline: false });
        receipt = await memory.supersedeLink(oldId, next.id || next.item_id, 'rollout', { scopeGoLives: schedule });
      }
      expect(receipt.status).toBe('scheduled');
      expect(receipt.old_item_id).toBe(oldId);
      expect(receipt.scope_go_lives).toEqual(schedule.map(entry => ({ ...entry, valid_from: entry.valid_from.replace('Z', '+00:00') })));
      const found = await memory.search(`test_scoped_u10 ${mode} amendment`, { topK: 20, memoryType: 'semantic', ...opts('B', '2029-02-08T00:00:00Z') });
      expect(found.results.map(r => r.item_id)).toContain(oldId);
      expect(found.results.map(r => r.item_id)).not.toContain(receipt.new_item_id);
    }
  });
  // A general edit may not change a decision's schedule since DECISION-DOOR-1. Reading an earlier schedule revision needs
  // a route that corrects one (BUG-DECISION-GO-LIVE-DATE-NOT-CORRECTABLE-1).
  it('G12 a general edit of the schedule is refused by name and changes nothing, now or as of before', async () => {
    const before = new Date();
    const correction = [{ scope: { site: 'A' }, valid_from: '2026-02-10T00:00:00Z' }, fixture.versions[1].scope_go_lives[1]];
    const refused = await memory.update(ids.v2, { properties: { scope_go_lives: correction } }).catch(error => error);
    expect(refused).toBeInstanceOf(DecisionHistoryProtectedError);
    expect(refused.status).toBe(409);
    for (const asOf of [before, new Date()]) {
      expect((await decisions.get(ids.v1, { ...opts('A'), asOf })).decision_id).toBe(ids.v2);
      const found = await memory.search('*', { topK: 1, memoryType: 'decision', ...opts('A'), asOfDate: asOf });
      expect(found.results.map(r => r.item_id)).toEqual([ids.v2]);
    }
  });
  it('G08 legacy global replacements and omitted qualifiers remain compatible', async () => {
    const old = (await decisions.create({ content: 'test_scoped_u10 legacy' })).decision_id;
    const receipt = await decisions.supersede(old, { new_content: 'legacy replacement', reason: 'legacy' });
    expect(receipt.status).toBe('superseded');
    expect((await decisions.get(old, { asOf: new Date().toISOString() })).status).toBe('superseded');
    expect((await decisions.get(receipt.new_decision_id)).status).toBe('active');
  });
});
