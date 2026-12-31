import { describe, it, expect, vi } from 'vitest';
import { OntologyAPI } from '../../../src/api/OntologyAPI.js';
import { AuthCore } from '../../../src/auth/AuthCore.js';
import { BaseAPI } from '../../../src/api/BaseAPI.js';
import { APIError } from '../../../src/errors/APIError.js';

function mockBaseAPI() {
  return {
    get: vi.fn().mockResolvedValue({ items: [], next_cursor: null }),
    post: vi.fn().mockResolvedValue({ ok: true })
  };
}

describe('OntologyAPI curation queue (ONTO-HITL-CURATE-1)', () => {
  it('listReviewQueue uses defaults (limit=100, no filters)', async () => {
    const api = mockBaseAPI();
    await new OntologyAPI(api).listReviewQueue();
    expect(api.get).toHaveBeenCalledWith('/memory/ontology/queue?limit=100');
  });

  it('listReviewQueue includes all filters when provided', async () => {
    const api = mockBaseAPI();
    await new OntologyAPI(api).listReviewQueue({
      tier: 'working',
      assignee: 'alice',
      source: 'llm',
      limit: 25,
      cursor: 'cursor-1'
    });
    expect(api.get).toHaveBeenCalledWith(
      '/memory/ontology/queue?limit=25&tier=working&assignee=alice&source=llm&cursor=cursor-1'
    );
  });

  it('approveReviewType posts expected_tier when provided', async () => {
    const api = mockBaseAPI();
    await new OntologyAPI(api).approveReviewType('Needs/Review', { expectedTier: 'working' });
    expect(api.post).toHaveBeenCalledWith('/memory/ontology/queue/Needs%2FReview/approve', {
      expected_tier: 'working'
    });
  });

  it('rejectReviewType omits expected_tier when not provided', async () => {
    const api = mockBaseAPI();
    await new OntologyAPI(api).rejectReviewType('Needs Review');
    expect(api.post).toHaveBeenCalledWith('/memory/ontology/queue/Needs%20Review/reject', {});
  });

  it('retireType retires a confirmed private record class', async () => {
    const api = mockBaseAPI();
    await new OntologyAPI(api).retireType('confirmed/private', 'superseded');
    expect(api.post).toHaveBeenCalledWith('/memory/ontology/types/confirmed%2Fprivate/retire', {
      reason: 'superseded'
    });
  });

  it('mergeReviewType posts into_id and expected_tier', async () => {
    const api = mockBaseAPI();
    await new OntologyAPI(api).mergeReviewType('Candidate', 'Canonical', {
      expectedTier: 'proposed'
    });
    expect(api.post).toHaveBeenCalledWith('/memory/ontology/queue/Candidate/merge', {
      into_id: 'Canonical',
      expected_tier: 'proposed'
    });
  });

  it('editPromoteReviewType posts edits and omits expected_tier', async () => {
    const api = mockBaseAPI();
    await new OntologyAPI(api).editPromoteReviewType('Candidate', { name: 'Canonical' });
    expect(api.post).toHaveBeenCalledWith('/memory/ontology/queue/Candidate/edit-promote', {
      edits: { name: 'Canonical' }
    });
  });

  it('assignReviewer posts null to clear assignment', async () => {
    const api = mockBaseAPI();
    await new OntologyAPI(api).assignReviewer('Candidate', null);
    expect(api.post).toHaveBeenCalledWith('/memory/ontology/queue/Candidate/assign', {
      assignee: null
    });
  });

  it('bulkReviewAction posts action, ids, params, and expected_tier', async () => {
    const api = mockBaseAPI();
    api.post = vi.fn().mockResolvedValue({
      results: [
        { id: 'Candidate', ok: true, error: null },
        { id: 'Missing', ok: false, error: 'not found' }
      ]
    });

    const result = await new OntologyAPI(api).bulkReviewAction(
      'merge',
      ['Candidate', 'Missing'],
      {
        params: { into_id: 'Canonical' },
        expectedTier: 'working'
      }
    );

    expect(result.results[0].ok).toBe(true);
    expect(result.results[1].error).toBe('not found');
    expect(api.post).toHaveBeenCalledWith('/memory/ontology/queue/bulk', {
      action: 'merge',
      ids: ['Candidate', 'Missing'],
      params: { into_id: 'Canonical' },
      expected_tier: 'working'
    });
  });
});

// WEB-ONTOLOGY-REVIEW-PAGE-1 (ontology-review-contract.json): through the real AuthCore and BaseAPI, only `fetch` is
// a stand-in. RECORDED shapes from the contract, not a live service.
const BASE = 'http://review.invalid';
const TYPE_ID = 'ot_3f2a';
const DECISION = {
  id: 'aud_2', action: 'reject', by: { name: 'Jon', kind: 'person' }, at: '2026-12-25T09:00:00+00:00',
  tier_before: 'working', tier_after: 'retired', undoes: null, undoable: true
};
const UNKNOWN_TEXT = 'We could not confirm whether this was saved. Reload to see the current state.';

/** `answer` is a Response factory, or throws the way `fetch` does when the connection is lost. */
function wire(answer = () => json(200, { ok: true })) {
  const sent = [];
  const fetchFn = vi.fn(async (url, init) => {
    const { pathname, searchParams } = new URL(url); // what a browser puts on the wire, dot segments resolved
    sent.push({
      method: init.method, path: pathname, query: Object.fromEntries(searchParams),
      body: init.body === undefined ? undefined : JSON.parse(init.body)
    });
    return answer();
  });
  const auth = new AuthCore({ mode: 'apiKey', apiKey: 'test-key', apiBaseUrl: BASE });
  return { sent, fetchFn, ontology: new OntologyAPI(new BaseAPI(auth, { fetchFn })) };
}

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Every write route of the contract, as one call each. */
const WRITES = {
  approve: o => o.approveReviewType(TYPE_ID),
  reject: o => o.rejectReviewType(TYPE_ID),
  undo: o => o.undoOntologyDecision(TYPE_ID, 'aud_2'),
  merge: o => o.mergeReviewType(TYPE_ID, 'ot_other'),
  editPromote: o => o.editPromoteReviewType(TYPE_ID, { name: 'Assay' }),
  assign: o => o.assignReviewer(TYPE_ID, null),
  bulk: o => o.bulkReviewAction('approve', [TYPE_ID]),
  addPattern: o => o.createPattern({ name: 'centrifuge', entityType: 'Instrument' }),
  changePattern: o => o.updateOntologyPattern('centrifuge', 'Instrument', { newEntityType: 'Reagent' }),
  deletePattern: o => o.deletePattern('centrifuge', 'Reagent')
};
const READS = {
  queue: o => o.listReviewQueue(),
  reviewed: o => o.listReviewedTypes(),
  history: o => o.getOntologyDecisions(TYPE_ID),
  typeNotes: o => o.getTypeNotes(TYPE_ID),
  reviewPatterns: o => o.listReviewPatterns(),
  patterns: o => o.listPatterns(),
  patternNotes: o => o.getPatternNotes('centrifuge', 'Instrument')
};
const failure = promise => promise.then(() => { throw new Error('expected a rejection'); }, error => error);

describe('OntologyAPI Types & patterns routes (WEB-ONTOLOGY-REVIEW-PAGE-1)', () => {
  it.each([
    ['undo', WRITES.undo, 'POST', `/memory/ontology/queue/${TYPE_ID}/undo`, {}, { decision_id: 'aud_2' }],
    ['reviewed', READS.reviewed, 'GET', '/memory/ontology/reviewed', { limit: '50' }],
    ['reviewed, next page', o => o.listReviewedTypes({ limit: 10, cursor: 'c 1' }), 'GET', '/memory/ontology/reviewed',
      { limit: '10', cursor: 'c 1' }],
    ['history', READS.history, 'GET', '/memory/ontology/queue/history', { type_id: TYPE_ID }],
    ['type notes', READS.typeNotes, 'GET', '/memory/ontology/queue/notes', { type_id: TYPE_ID }],
    ['pattern notes', READS.patternNotes, 'GET', '/memory/ontology/patterns/notes',
      { name: 'centrifuge', entity_type: 'Instrument' }],
    ['patterns of the page', READS.reviewPatterns, 'GET', '/memory/ontology/patterns/review', {}],
    ['patterns, old list', READS.patterns, 'GET', '/memory/ontology/patterns', {}],
    ['change a type', WRITES.changePattern, 'PATCH', '/memory/ontology/patterns', {},
      { name: 'centrifuge', entity_type: 'Instrument', new_entity_type: 'Reagent' }],
    ['change a word', o => o.updateOntologyPattern('r/d', 'Room', { newName: 'r&d' }), 'PATCH', '/memory/ontology/patterns',
      {}, { name: 'r/d', entity_type: 'Room', new_name: 'r&d' }]
  ])('%s', async (_label, call, method, path, query, body) => {
    const { sent, ontology } = wire(() => json(200, { marker: 1 }));
    expect(await call(ontology)).toEqual({ marker: 1 });
    expect(sent).toEqual([{ method, path, query, body }]);
  });

  // H1 to H3, plus names that look encoded already or like a path.
  it.each(['R/D Site', 'r/d', '100% Test', 'Q&A?', 'Größe', 'A#1', '50%20x', 'a/../b', 'https://schema.org/Person'])(
    'the name %s reaches exactly its own type and pattern', async name => {
      const { sent, ontology } = wire();
      for (const [action, call] of [
        ['approve', () => ontology.approveReviewType(name)], ['reject', () => ontology.rejectReviewType(name)],
        ['undo', () => ontology.undoOntologyDecision(name, 'aud_2')], ['merge', () => ontology.mergeReviewType(name, name)],
        ['edit-promote', () => ontology.editPromoteReviewType(name, {})], ['assign', () => ontology.assignReviewer(name, null)]
      ]) {
        await call();
        const segments = sent.at(-1).path.split('/');
        expect(segments).toHaveLength(6);
        expect(segments.slice(0, 4).concat(segments[5])).toEqual(['', 'memory', 'ontology', 'queue', action]);
        expect(decodeURIComponent(segments[4])).toBe(name);
      }
      await ontology.deletePattern(name, name);
      const segments = sent.at(-1).path.split('/');
      expect(segments).toHaveLength(5);
      expect(decodeURIComponent(segments[4])).toBe(name);
      expect(sent.at(-1).query).toEqual({ entity_type: name });
      await ontology.deletePattern(name, name, 3);
      expect(sent.at(-1).query).toEqual({ entity_type: name, expected_stored: '3' });
      await expect(ontology.deletePattern(name, name, 0)).rejects.toThrow(TypeError);
      await ontology.getOntologyDecisions(name);
      expect(sent.at(-1).query).toEqual({ type_id: name });
      await ontology.getTypeNotes(name);
      expect(sent.at(-1).query).toEqual({ type_id: name });
      await ontology.getPatternNotes(name, name);
      expect(sent.at(-1).query).toEqual({ name, entity_type: name });
      await ontology.unhideType('reg', name);
      expect(decodeURIComponent(sent.at(-1).path.split('/').at(-1))).toBe(name);
    });

  it.each(['', '.', '..', undefined, null])('refuses %s in a path before anything is sent', async name => {
    const { fetchFn, ontology } = wire();
    await expect(ontology.approveReviewType(name)).rejects.toThrow(TypeError);
    await expect(ontology.deletePattern(name, 'Room')).rejects.toThrow(TypeError);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('OntologyAPI Types & patterns errors (WEB-ONTOLOGY-REVIEW-PAGE-1)', () => {
  // Every code of the contract with its status.
  it.each([
    ['not_found', 404], ['workspace_forbidden', 403], ['read_only', 403], ['decided_meanwhile', 409, DECISION],
    ['changed_meanwhile', 409], ['tier_mismatch', 409], ['already_undone', 409, { ...DECISION, action: 'undo' }],
    ['merged_away', 409, { ...DECISION, action: 'merge' }], ['merged_away', 409, null], ['ambiguous_name', 409],
    ['not_undoable', 409], ['pattern_exists', 409], ['shared_pattern', 403], ['invalid', 400], ['could_not_save', 503],
    ['outcome_unknown', 503], ['unsupported', 501]
  ])('a write refused with %s (%i) keeps its code and decision', async (code, status, decision) => {
    const { fetchFn, ontology } = wire(() => json(status, { detail: 'A sentence.', code, decision }));
    for (const call of Object.values(WRITES)) {
      const error = await failure(call(ontology));
      expect(error).toBeInstanceOf(APIError);
      expect(error).toMatchObject({ status, code, decision: decision ?? null, message: 'A sentence.' });
    }
    expect(fetchFn).toHaveBeenCalledTimes(Object.keys(WRITES).length);
  });

  it.each([['not_found', 404], ['ambiguous_name', 409], ['could_not_read', 503], ['could_not_check', 503], ['unsupported', 501]])(
    'a read refused with %s (%i) keeps its code', async (code, status) => {
      const { ontology } = wire(() => json(status, { detail: 'A sentence.', code }));
      for (const call of Object.values(READS)) {
        expect(await failure(call(ontology))).toMatchObject({ status, code, decision: null, message: 'A sentence.' });
      }
    });

  it('401 is not_signed_in for reads and writes', async () => {
    const { ontology } = wire(() => json(401, { detail: 'no', code: 'not_signed_in' }));
    expect(await failure(READS.queue(ontology))).toMatchObject({ status: 401, code: 'not_signed_in', decision: null });
    expect(await failure(WRITES.approve(ontology))).toMatchObject({ status: 401, code: 'not_signed_in', decision: null });
  });

  it('the schema error of a merge keeps its violations', async () => {
    const detail = { message: 'Schema refused', violations: [{ item_id: 'i1' }] };
    const { ontology } = wire(() => json(400, { detail, code: 'invalid' }));
    const error = await failure(WRITES.merge(ontology));
    expect(error).toMatchObject({ status: 400, code: 'invalid', message: 'Schema refused' });
    expect(error.detail.detail).toEqual(detail);
  });

  const lost = {
    'connection lost': () => { throw new TypeError('Failed to fetch'); },
    'error page of a server in between': () => new Response('<h1>Bad gateway</h1>', { status: 502, headers: { 'Content-Type': 'text/html' } }),
    'foreign code of a server in between': () => json(504, { code: 'gateway_timeout' }),
    'timeout of a server in between': () => new Response('', { status: 408 }),
    'success that cannot be read': () => new Response('{"ok": tr', { status: 200, headers: { 'Content-Type': 'application/json' } })
  };
  it.each(Object.entries(lost))('a write with %s is not confirmed and sent once', async (_label, answer) => {
    for (const call of Object.values(WRITES)) {
      const { fetchFn, ontology } = wire(answer);
      const error = await failure(call(ontology));
      expect(error).toBeInstanceOf(APIError);
      expect(error).toMatchObject({ code: 'outcome_unknown', decision: null, message: UNKNOWN_TEXT });
      expect(fetchFn).toHaveBeenCalledTimes(1);
    }
  });

  it.each(Object.entries(lost))('a read with %s never says a save is unconfirmed', async (_label, answer) => {
    const { ontology } = wire(answer);
    const error = await failure(READS.queue(ontology));
    expect(error.code).not.toBe('outcome_unknown');
    expect(error.message).not.toBe(UNKNOWN_TEXT);
  });

  it('a refusal without a code (an older service) is not turned into an unconfirmed save', async () => {
    const { ontology } = wire(() => json(409, { detail: 'expected_tier mismatch' }));
    expect(await failure(WRITES.approve(ontology))).toMatchObject({ status: 409, code: null, message: 'expected_tier mismatch' });
  });

  it('bulk rows keep their own code and decision', async () => {
    const results = [{ id: TYPE_ID, ok: false, error: 'x', code: 'decided_meanwhile', decision: DECISION }];
    const { ontology } = wire(() => json(200, { results }));
    expect(await WRITES.bulk(ontology)).toEqual({ results });
  });
});
