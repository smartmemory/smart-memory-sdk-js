// DECISION-WEEKLY-DIGEST-1: getDigest. The answer below is the shape the real route returned in the service's
// tests/security/test_decision_digest_route.py run (recorded, trimmed), not a live service.
import { describe, expect, it, vi } from 'vitest';
import { DecisionAPI } from '../../../src/api/DecisionAPI.js';

const DIGEST = {
  since: '2026-11-16T00:00:00+00:00',
  until: '2026-11-23T00:00:00+00:00',
  decided: [{ kind: 'decided', decision_id: 'd3', text: 'Screening visits may happen up to 3 days before or after the scheduled date.', reason: 'Protocol amendment 2 widened the visit window.', link: '/decisions?decision=d3' }],
  changed: [],
  conflicts: [],
  quiet: false,
  coverage: { undated: 0 },
  truncated: false,
};

describe('decision digest', () => {
  it('reads the literal path with both bounds, dates as UTC, each encoded once', async () => {
    const base = { get: vi.fn().mockResolvedValue(DIGEST) };
    const decisions = new DecisionAPI(base);
    const answer = await decisions.getDigest({ since: new Date('2026-11-16T00:00:00Z'), until: '2026-11-23T00:00:00+08:00' });
    expect(base.get).toHaveBeenLastCalledWith(
      '/memory/decisions/digest?since=2026-11-16T00%3A00%3A00.000Z&until=2026-11-23T00%3A00%3A00%2B08%3A00'
    );
    expect(answer).toEqual(DIGEST);
  });

  it('passes a 400 invalid_window through as a named refusal', async () => {
    const error = Object.assign(new Error('Bad Request'), { status: 400, data: { detail: { code: 'invalid_window', reason: 'until is not after since' } } });
    const base = { get: vi.fn().mockRejectedValue(error) };
    await expect(new DecisionAPI(base).getDigest({ since: '2026-11-23T00:00:00Z', until: '2026-11-16T00:00:00Z' })).rejects.toMatchObject({ status: 400 });
  });
});
