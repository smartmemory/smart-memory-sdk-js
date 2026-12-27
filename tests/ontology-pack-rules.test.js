// PACKS-RULES-SURFACES-1: the pack rules methods send what the contract says and reject with typed errors.
// Contract: smart-memory-docs/docs/features/PACKS-RULES-1/rules-contract.json (`surfaces`)
import { describe, it, expect } from 'vitest';
import { SmartMemoryClient } from '../src/api/SmartMemoryClient.js';
import { APIError } from '../src/errors/APIError.js';

const BASE = 'http://rules.invalid';
const DIGEST = `sha256:${'a'.repeat(64)}`;

function make(status, body) {
  const seen = [];
  const fetchFn = async (url, init) => {
    seen.push([init.method, url.slice(BASE.length), init.body ? JSON.parse(init.body) : undefined]);
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  const c = new SmartMemoryClient({ apiBaseUrl: BASE, apiKey: 'k', storage: 'memory', fetchFn });
  c.setWorkspaceId('ws-acme');
  return { rules: c.ontology, seen };
}

describe('pack rules (PACKS-RULES-SURFACES-1)', () => {
  it.each([
    ['previewPackRules', [], 'POST', 'preview', {}],
    ['previewPackRules', [{ policy: {} }], 'POST', 'preview', { policy: {} }],
    ['previewPackRules', [{ rollbackTo: DIGEST }], 'POST', 'preview', { rollback_to: DIGEST }],
    ['activatePackRules', [DIGEST, 'op-1'], 'POST', 'activate', { operation_id: 'op-1', preview_id: DIGEST }],
    ['activatePackRules', [DIGEST, 'op-1', { rollbackTo: DIGEST }], 'POST', 'activate',
      { operation_id: 'op-1', preview_id: DIGEST, rollback_to: DIGEST }],
    ['listPackRuleFindings', [], 'GET', 'findings?limit=50', undefined],
    ['listPackRuleFindings', [{ after: DIGEST, limit: 2 }], 'GET',
      `findings?limit=2&after=${encodeURIComponent(DIGEST)}`, undefined],
    ['getPackRulesCheck', [], 'GET', 'check', undefined],
  ])('%s %j', async (name, args, method, path, body) => {
    const answer = { findings: [], next: null, check: { checked: 'not checked yet' } };
    const { rules, seen } = make(200, answer);
    expect(await rules[name](...args)).toEqual(answer);
    expect(seen).toEqual([[method, `/memory/ontology/packs/rules/${path}`, body]]);
  });

  it('a policy keeps its keys as they are', async () => {
    const policy = { fields: { 'work.WorkItem.priority': { values: ['p0'] } }, rules: { 'work/WorkItem.due': 'off' } };
    const { rules, seen } = make(200, {});
    await rules.previewPackRules({ policy });
    expect(seen[0][2]).toEqual({ policy });
  });

  it.each([
    [400, 'policy_choice_not_permitted'],
    [403, 'not_permitted'],
    [404, 'switch_off'],
    [409, 'activation_stale'],
    [503, 'rules_unavailable'],
  ])('a %i refusal rejects with its code and reasons', async (status, code) => {
    for (const call of [(r) => r.previewPackRules(), (r) => r.activatePackRules(DIGEST, 'op'),
      (r) => r.listPackRuleFindings(), (r) => r.getPackRulesCheck()]) {
      const { rules } = make(status, { detail: { code, reasons: ['why'] } });
      const told = await call(rules).catch((e) => e);
      expect(told).toBeInstanceOf(APIError);
      expect(told).toMatchObject({ status, code, reasons: ['why'] });
    }
  });

  it('an error without a code says so', async () => {
    const { rules } = make(403, { detail: 'Access denied: insufficient workspace permissions' });
    await expect(rules.previewPackRules()).rejects.toMatchObject({ status: 403, code: null, reasons: [] });
  });
});
