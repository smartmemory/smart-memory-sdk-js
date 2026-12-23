// DECISION-COMPARE-DATES-1: compareDates, what changed in the rules between two dates.
// RECORDED response (contract `smart-memory-docs` docs/features/DECISION-COMPARE-DATES-1/compare-contract.json, frozen note
// N5), not a live service. The real-service run of the same route is smart-memory-service
// tests/security/test_decision_compare_dates_notes.py.
import { describe, expect, it, vi } from 'vitest';
import { DecisionAPI } from '../../../src/api/DecisionAPI.js';

const N5 = {
  from: '2026-06-01T23:59:59.999999+00:00',
  to: '2026-08-01T23:59:59.999999+00:00',
  site: '03',
  changes: [{
    kind: 'replaced', site: '03', took_effect: '2026-08-01T00:00:00+00:00', recorded_by: 'human:alex', reason: 'weight-based dosing',
    before: { decision_id: 'd', content: 'TRX-401 dose is 50 mg once daily.', in_force_from: '2026-02-01T00:00:00+00:00' },
    after: { decision_id: 'd2', content: 'TRX-401 dose is 75 mg once daily.', in_force_from: '2026-08-01T00:00:00+00:00' },
  }],
  counts: { added: 0, replaced: 1, retracted: 0, restored: 0, ended: 0, unchanged: 2 },
  undated: 0,
};

function apiWith(answer) {
  const base = { get: vi.fn().mockResolvedValue(answer) };
  return { base, decisions: new DecisionAPI(base) };
}

describe('compareDates', () => {
  it('is one call with both dates, the site only when set and a Date in UTC', async () => {
    const { base, decisions } = apiWith(N5);
    expect(await decisions.compareDates({ from: '2026-06-01', to: '2026-08-01', site: '03' })).toEqual(N5);
    expect(base.get).toHaveBeenCalledTimes(1);
    expect(base.get).toHaveBeenLastCalledWith('/memory/decisions/compare?from=2026-06-01&to=2026-08-01&site=03');
    await decisions.compareDates({ from: '2026-06-01', to: new Date('2026-08-01T00:00:00Z') });
    expect(base.get).toHaveBeenLastCalledWith(
      `/memory/decisions/compare?from=2026-06-01&to=${encodeURIComponent('2026-08-01T00:00:00.000Z')}`,
    );
  });

  it('an id spelled compare never reaches this route', async () => {
    const { base, decisions } = apiWith(N5);
    await expect(decisions.getHistory('compare')).rejects.toThrow(/Invalid id/);
    expect(base.get).not.toHaveBeenCalled();
  });

  it.each(['invalid_date', 'reversed_dates', 'invalid_site'])('exposes the refusal code %s', async code => {
    const error = Object.assign(new Error('bad value'), { status: 400, detail: { detail: { code, message: 'bad value' } } });
    const decisions = new DecisionAPI({ get: vi.fn().mockRejectedValue(error) });
    await expect(decisions.compareDates({ from: '2026-10-15', to: '2026-06-01' })).rejects.toMatchObject({ code, reason: 'bad value' });
  });
});
