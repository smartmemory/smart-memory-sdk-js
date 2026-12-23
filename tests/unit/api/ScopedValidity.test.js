// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MemoryAPI } from '../../../src/api/MemoryAPI.js';
import { DecisionAPI } from '../../../src/api/DecisionAPI.js';
import { APIError } from '../../../src/errors/APIError.js';

// Anchored assignments are consumed by docs/contract-consumers.json's pin scanner.
// tests/integration/ScopedValidity.realuse.test.js reads them from here, so there is one place to change.
let SCOPED_VALIDITY_VERSION, FIXTURES_DIGEST;
SCOPED_VALIDITY_VERSION = 2;
FIXTURES_DIGEST = "a4756030405465024f25ba7ba1665b4fd8e1e3cf2972b63ae6e1c8107561aa07";

const at = new Date('2026-02-08T00:00:00Z');
const businessScope = { site: 'A & B/+' };
const scopeGoLives = [{ scope: businessScope, valid_from: at }];
const wireSchedule = [{ scope: businessScope, valid_from: at.toISOString() }];
// A recording transport tests pure serialization only. The golden rows against a live service are in
// tests/integration/ScopedValidity.realuse.test.js.
function recording() {
  const requests = [];
  const api = Object.fromEntries(['get', 'post'].map(method => [method, async (...args) => {
    requests.push({ method, args });
    return args;
  }]));
  return { memory: new MemoryAPI(api), decisions: new DecisionAPI(api), requests };
}
function query(path) { return new URL(path, 'https://serialization.invalid').searchParams; }

it('names the contract version and the fixture digest', () => {
  expect(SCOPED_VALIDITY_VERSION).toBeGreaterThan(0);
  expect(FIXTURES_DIGEST).toMatch(/^[0-9a-f]{64}$/);
});

describe('serialization', () => {
  it('maps memory search qualifiers, Dates and independent transaction time', async () => {
    const { memory, requests } = recording();
    await memory.search('CRF', { businessScope, validAt: at, asOfDate: at });
    expect(requests[0].args).toEqual(['/memory/search', {
      query: 'CRF', top_k: 5, enable_hybrid: true, business_scope: businessScope,
      valid_at: at.toISOString(), as_of_date: at.toISOString(),
    }]);
  });
  it('maps both generic replacement forms without mutating the caller schedule', async () => {
    const { memory, requests } = recording();
    await memory.supersede('old/+', { content: 'amendment', reason: 'rollout', scopeGoLives });
    await memory.supersedeLink('old/+', 'new', 'rollout', { scopeGoLives });
    expect(requests[0].args).toEqual(['/memory/old%2F%2B/supersede', {
      content: 'amendment', memory_type: undefined, metadata: {}, reason: 'rollout', scope_go_lives: wireSchedule,
    }]);
    expect(requests[1].args).toEqual(['/memory/old%2F%2B/supersede-link', {
      new_item_id: 'new', reason: 'rollout', scope_go_lives: wireSchedule,
    }]);
    expect(scopeGoLives[0].valid_from).toBe(at);
  });
  it('maps scalar validFrom on generic and decision writes', async () => {
    const { memory, decisions, requests } = recording();
    await memory.supersede('old', { content: 'new', validFrom: at });
    await memory.supersedeLink('old', 'new', null, { validFrom: at });
    await decisions.supersede('old', { new_content: 'new', reason: 'global', validFrom: at });
    for (const request of requests) expect(request.args[1].valid_from).toBe(at.toISOString());
  });
  it('maps decision create and replacement schedules with snake_case nested fields', async () => {
    const { decisions, requests } = recording();
    await decisions.create({ content: 'CRF', scopeGoLives });
    await decisions.supersede('old', { new_content: 'new', reason: 'rollout', scopeGoLives });
    for (const request of requests) {
      expect(request.args[1].scope_go_lives).toEqual(wireSchedule);
      expect(request.args[1]).not.toHaveProperty('scopeGoLives');
    }
  });
  it.each(['list', 'search', 'get', 'getProvenance'])('encodes decision %s qualifiers exactly once', async method => {
    const { decisions, requests } = recording();
    const options = { businessScope, validAt: at, asOf: at };
    if (method === 'list') await decisions.list({ domain: 'CRF', ...options });
    else if (method === 'search') await decisions.search('CRF & +', 7, options);
    else await decisions[method]('old', options);
    const path = requests[0].args[0];
    expect(path).not.toContain('/?');
    const params = query(path);
    expect(JSON.parse(params.get('business_scope'))).toEqual(businessScope);
    expect(params.get('valid_at')).toBe(at.toISOString());
    expect(params.get('as_of')).toBe(at.toISOString());
    expect(params.has('businessScope')).toBe(false);
    if (method === 'search') expect(params.get('topic')).toBe('CRF & +');
  });
  it('keeps omitted/null qualifiers and legacy request shapes unchanged', async () => {
    const { memory, decisions, requests } = recording();
    await memory.search('CRF', { businessScope: null, validAt: undefined });
    expect(requests.at(-1).args[1]).toEqual({ query: 'CRF', top_k: 5, enable_hybrid: true });
    await memory.supersedeLink('old', 'new');
    expect(requests.at(-1).args[1]).toEqual({ new_item_id: 'new', reason: null });
    await decisions.get('old', { businessScope: null, validAt: null });
    expect(requests.at(-1).args[0]).toBe('/memory/decisions/old');
    await decisions.supersede('old', { new_content: 'new', reason: 'legacy' });
    expect(requests.at(-1).args[1]).toEqual({ new_content: 'new', reason: 'legacy' });
  });
  it.each(['metadata_filter', 'business_scope', 'valid_at', 'businessScopes'])('rejects unknown search option %s before sending', async name => {
    const { memory, requests } = recording();
    await expect(memory.search('', { [name]: {} })).rejects.toThrow(/option/i);
    expect(requests).toEqual([]);
  });
  it('does not retry or transform typed write errors', async () => {
    const error = new APIError('conflict', 409, { detail: { code: 'scoped_validity_conflict' } });
    let calls = 0;
    const decisions = new DecisionAPI({ post: async () => { calls++; throw error; } });
    await expect(decisions.supersede('old', { new_content: 'new', scopeGoLives })).rejects.toBe(error);
    expect(calls).toBe(1);
  });
});
