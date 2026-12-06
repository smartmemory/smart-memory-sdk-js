// DECISION-RIPPLE-ALERT-1: the "reviewed, still fine" mark, against
// smart-memory-docs docs/features/DECISION-RIPPLE-ALERT-1/ripple-review-contract.json.
import { expect, it, vi } from 'vitest';
import { DecisionAPI } from '../../../src/api/DecisionAPI.js';
import { BaseAPI } from '../../../src/api/BaseAPI.js';
import { APIError } from '../../../src/errors/APIError.js';

const reply = {
  decision_id: 'dec_b',
  source_id: 'dec_a',
  change: '73858442f3db69a12ddfe272',
  change_kind: 'replaced',
  reviewed_by: 'human:user_1',
  reviewed_at: '2026-12-06T08:00:00+00:00',
  note: 'Price list stays in euros for EU customers.',
};

function transport(status, body) {
  const auth = {
    apiBaseUrl: 'https://sdk.invalid',
    getAuthHeaders: (headers = {}) => ({ ...headers, 'X-Workspace-Id': 'ws-test' }),
    getRequestOptions: options => options,
  };
  const fetchFn = vi.fn(async () => Response.json(body, { status }));
  return { fetchFn, decisions: new DecisionAPI(new BaseAPI(auth, { fetchFn })) };
}

it('posts the note to the ripple-review route and returns the mark', async () => {
  const { decisions, fetchFn } = transport(200, reply);
  await expect(decisions.markDecisionRippleReviewed('dec b', reply.note)).resolves.toEqual(reply);
  const [[url, options]] = fetchFn.mock.calls;
  expect(url).toBe('https://sdk.invalid/memory/decisions/dec%20b/ripple-review');
  expect(options.method).toBe('POST');
  expect(JSON.parse(options.body)).toEqual({ note: reply.note });
});

it.each([
  [409, { detail: { error: 'nothing_to_review', message: 'nothing to review' } }],
  [409, { detail: { error: 'change_unsettled', message: 'replaced more than 64 times' } }],
  [403, { detail: 'Only a person can approve reviews in this workspace' }],
  [404, { detail: 'Decision not found: dec_b' }],
])('keeps the %s refusal typed', async (status, body) => {
  const { decisions } = transport(status, body);
  const error = await decisions.markDecisionRippleReviewed('dec_b', 'n').catch(e => e);
  expect(error).toBeInstanceOf(APIError);
  expect(error).toMatchObject({ status });
});

it('refuses an invalid id before fetch', async () => {
  const { decisions, fetchFn } = transport(200, reply);
  await expect(decisions.markDecisionRippleReviewed('../effects', 'n')).rejects.toThrow(/Invalid id/);
  expect(fetchFn).not.toHaveBeenCalled();
});
