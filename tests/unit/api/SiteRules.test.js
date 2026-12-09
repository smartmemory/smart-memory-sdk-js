// SITE-RULES-ON-DATE-1: getSiteRules, every rule in force at one site on one date in one call.
// RECORDED response (contract `smart-memory-docs` docs/features/SITE-RULES-ON-DATE-1/site-rules-contract.json, frozen
// note S2: site 07 on 2026-09-30), not a live service. The real-service run of the same route is smart-memory-service
// tests/security/test_site_rules_on_date_notes.py.
import { describe, expect, it, vi } from 'vitest';
import { DecisionAPI } from '../../../src/api/DecisionAPI.js';

const row = (id, content, from, next = null) => ({
  decision_id: id, content, decision_type: 'policy', domain: null, from,
  recorded_at: '2026-05-01T09:00:00+00:00', recorded_by: 'human:alice', decided_by: null, replaced: null, next,
});
const S2 = {
  scope: { site: '07' },
  at: '2026-09-30T00:00:00+00:00',
  as_of: null,
  count: 2,
  in_force: [
    row('r1', 'Screening visits need two staff present.', '2026-06-01T00:00:00+00:00'),
    row('r2', 'Each site may enroll at most 15 participants.', '2026-09-01T00:00:00+00:00', {
      decision_id: 'r2b', visible: true, content: 'Each site may enroll at most 20 participants.', from: '2026-10-01T00:00:00+00:00',
    }),
  ],
  starts_later: [],
  undated: [],
  unplaced: [],
};

function apiWith(answer) {
  const base = { get: vi.fn().mockResolvedValue(answer) };
  return { base, decisions: new DecisionAPI(base) };
}

describe('getSiteRules', () => {
  it('is one call: the site once as JSON, dates only when set', async () => {
    const { base, decisions } = apiWith(S2);
    const answer = await decisions.getSiteRules({ site: '07' }, { at: '2026-09-30' });
    expect(base.get).toHaveBeenCalledTimes(1);
    expect(base.get).toHaveBeenLastCalledWith(
      `/memory/decisions/site-rules?scope=${encodeURIComponent('{"site":"07"}')}&at=2026-09-30`,
    );
    expect(answer.in_force.map(r => r.decision_id)).toEqual(['r1', 'r2']);
    expect(answer.in_force[1].next.from).toBe('2026-10-01T00:00:00+00:00');
    await decisions.getSiteRules({ site: '07' });
    expect(base.get).toHaveBeenLastCalledWith(`/memory/decisions/site-rules?scope=${encodeURIComponent('{"site":"07"}')}`);
  });

  it('sends asOf as as_of and a Date in UTC', async () => {
    const { base, decisions } = apiWith(S2);
    await decisions.getSiteRules({ site: '07' }, { at: new Date('2026-08-15T00:00:00Z'), asOf: '2026-07-01T00:00:00Z' });
    expect(base.get).toHaveBeenLastCalledWith(
      `/memory/decisions/site-rules?scope=${encodeURIComponent('{"site":"07"}')}&at=${encodeURIComponent('2026-08-15T00:00:00.000Z')}&as_of=${encodeURIComponent('2026-07-01T00:00:00Z')}`,
    );
  });

  it('an id spelled site-rules never reaches this route', async () => {
    const { base, decisions } = apiWith(S2);
    await expect(decisions.getHistory('site-rules')).rejects.toThrow(/Invalid id/);
    expect(base.get).not.toHaveBeenCalled();
  });

  it.each(['invalid_scope', 'invalid_at_or_scope'])('exposes the refusal code %s', async code => {
    const error = Object.assign(new Error('bad value'), { status: 400, detail: { detail: { code, message: 'bad value' } } });
    const decisions = new DecisionAPI({ get: vi.fn().mockRejectedValue(error) });
    await expect(decisions.getSiteRules({ site: '07' }, { at: 'soon' })).rejects.toMatchObject({ code, reason: 'bad value' });
  });
});
