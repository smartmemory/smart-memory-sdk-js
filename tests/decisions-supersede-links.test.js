// BUG-DEC-SUPERSEDE-API-1: supersede sends tags/domain and reads the replacement's shape; getDecisionDependsOn reads links.
import { describe, it, expect, vi } from 'vitest';
import { DecisionAPI } from '../src/api/DecisionAPI.js';

function recording(reply) {
  const api = { get: vi.fn(() => Promise.resolve(reply)), post: vi.fn(() => Promise.resolve(reply)) };
  return { api, decisions: new DecisionAPI(api) };
}

describe('DecisionAPI.supersede tags and domain', () => {
  it('sends tags and domain and returns the replacement shape', async () => {
    const shape = {
      old_decision_id: 'dec_1', new_decision_id: 'dec_2', decision_id: 'dec_2', status: 'superseded',
      tags: ['db'], domain: 'infra', new_decision: { decision_id: 'dec_2', status: 'active' }
    };
    const { api, decisions } = recording(shape);

    const out = await decisions.supersede('dec_1', { new_content: 'Use Postgres', reason: 'scale', domain: 'infra', tags: ['db'] });

    const [path, body] = api.post.mock.calls[0];
    expect(path).toBe('/memory/decisions/dec_1/supersede');
    expect(body).toMatchObject({ domain: 'infra', tags: ['db'] });
    expect(out.decision_id).toBe(out.new_decision_id);
    expect(out.new_decision.status).toBe('active');
  });

  it('still refuses an unknown key', async () => {
    const { decisions } = recording({});
    await expect(decisions.supersede('dec_1', { new_content: 'c', reason: 'r', flavour: 1 })).rejects.toThrow(/unknown field/);
  });
});

describe('DecisionAPI.supersede onto a saved decision (CORE-DECISION-CURRENT-BY-TIME-1)', () => {
  it('sends only reason and replacement_id, from either spelling', async () => {
    const { api, decisions } = recording({ old_decision_id: 'dec_1', new_decision_id: 'dec_2', status: 'superseded' });
    await decisions.supersede('dec_1', { reason: 'saved first', replacementId: 'dec_2' });
    await decisions.supersede('dec_1', { reason: 'saved first', replacement_id: 'dec_2' });
    for (const [path, body] of api.post.mock.calls) {
      expect(path).toBe('/memory/decisions/dec_1/supersede');
      expect(body).toEqual({ reason: 'saved first', replacement_id: 'dec_2' });
    }
  });

  it('refuses replacement fields with it before any request', async () => {
    const { api, decisions } = recording({});
    await expect(decisions.supersede('dec_1', { reason: 'r', replacementId: 'dec_2', new_content: 'x' })).rejects.toThrow(/drop new_content/);
    await expect(decisions.supersede('dec_1', { reason: 'r', replacementId: 'dec_2', validFrom: '2026-12-01' })).rejects.toThrow(/drop validFrom/);
    await expect(decisions.supersede('dec_1', { reason: 'r', replacementId: 'dec_2', replacement_id: 'dec_3' })).rejects.toThrow(/twice/);
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('DecisionAPI.getDecisionDependsOn', () => {
  it('GETs the depends-on route and returns both directions', async () => {
    const links = {
      decision_id: 'dec_1', depends_on: ['dec_0'], depended_on_by: ['dec_2'],
      depends_on_links: [{ id: 'dec_0', suggested: false }], depended_on_by_links: [{ id: 'dec_2', suggested: true }]
    };
    const { api, decisions } = recording(links);

    expect(await decisions.getDecisionDependsOn('dec_1')).toEqual(links);
    expect(api.get.mock.calls[0][0]).toBe('/memory/decisions/dec_1/depends-on');
  });

  it('refuses an id that could leave its route before any request', async () => {
    const { api, decisions } = recording({});
    await expect(decisions.getDecisionDependsOn('x/retract#')).rejects.toThrow(/Invalid id/);
    expect(api.get).not.toHaveBeenCalled();
  });
});
