import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MemoryAPI } from '../../../src/api/MemoryAPI.js';

// DIST-LITE-9 — contract: docs/features/DIST-LITE-9/ask-contract.json
describe('MemoryAPI.ask', () => {
  let baseAPI;
  let api;

  beforeEach(() => {
    baseAPI = {
      get: vi.fn().mockResolvedValue({}),
      post: vi.fn().mockResolvedValue({
        answer: 'No.',
        reasoning: 'Zed trusts Yara.',
        evidence: [{ item_id: 'mem_amulet', content: 'Zed does not believe it.' }],
        relations: [
          { source: 'Zed', type: 'trusts', target: 'Yara', source_id: 'ent_zed', target_id: 'ent_yara' },
        ],
      }),
      delete: vi.fn().mockResolvedValue(null),
    };
    api = new MemoryAPI(baseAPI);
  });

  it('POSTs /memory/ask with the default limit', async () => {
    await api.ask('Does Zed believe the amulet was stolen by Yara?');
    expect(baseAPI.post).toHaveBeenCalledWith('/memory/ask', {
      question: 'Does Zed believe the amulet was stolen by Yara?',
      limit: 5,
    });
  });

  it('returns a dated decision block with its day unchanged', async () => {
    // BUG-ASK-LIMIT1-SOURCE-NOTE-OUTRANKS-DECISION-1: the decision in force on the asked day, replaced since.
    const decision = {
      decision_id: 'd_cap30',
      content: 'Enrolment cap of 30 per site.',
      status: 'superseded',
      effective_at: '2025-12-03',
      replaced: [],
      reason: '',
      match: 'meaning',
      rationale: '',
      in_force_on: '2026-01-01',
    };
    baseAPI.post.mockResolvedValueOnce({ answer: 'The cap was 30.', decision });
    const result = await api.ask('What was our enrolment cap on 1 January 2026?');
    expect(result.decision).toEqual(decision);
  });

  it('passes the related decisions and notes through unchanged', async () => {
    // DEMO-1204-ASK-RELATED-LISTS-1: the lists sit beside the unchanged answer string.
    const wire = {
      answer: 'No decision is recorded on this. Related decisions: "Deviation logging, v1.1" [dec_log]. Related notes: "Visit schedule" [n_visit].',
      answer_lead: 'No decision is recorded on this.',
      related_decisions: [{ id: 'dec_log', text: 'Deviation logging, v1.1' }],
      related_notes: [{ id: 'n_visit', text: 'Visit schedule' }],
      answer_notice: 'A suggested rule is waiting for confirmation: Weekend visits need sign-off.',
      used_evidence_ids: ['dec_log', 'n_visit'],
    };
    baseAPI.post.mockResolvedValueOnce(wire);
    const result = await api.ask("What's the visit window on weekends?");
    expect(result).toEqual(wire);
  });

  it('forwards an explicit limit', async () => {
    await api.ask('who stole it', { limit: 12 });
    expect(baseAPI.post).toHaveBeenCalledWith('/memory/ask', { question: 'who stole it', limit: 12 });
  });

  it('omits reasoning at its default so every client sends the same body', async () => {
    await api.ask('who stole it');
    expect(baseAPI.post.mock.calls[0][1]).not.toHaveProperty('reasoning');
  });

  it('sends reasoning only when suppressed', async () => {
    await api.ask('who stole it', { reasoning: false });
    expect(baseAPI.post).toHaveBeenCalledWith('/memory/ask', {
      question: 'who stole it',
      limit: 5,
      reasoning: false,
    });
  });

  it('returns the contract body unchanged, node ids included', async () => {
    const result = await api.ask('who trusts whom');
    expect(Object.keys(result).sort()).toEqual(['answer', 'evidence', 'reasoning', 'relations']);
    expect(result.evidence[0].item_id).toBe('mem_amulet');
    expect(result.relations[0].source_id).toBe('ent_zed');
    expect(result.relations[0].target_id).toBe('ent_yara');
  });
});
