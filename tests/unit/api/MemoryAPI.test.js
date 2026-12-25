import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MemoryAPI } from '../../../src/api/MemoryAPI.js';
import { RECEIPT, KEY_RE } from './receiptFixtures.js';

const KEY = { idempotency_key: expect.stringMatching(KEY_RE) };

describe('MemoryAPI', () => {
  let baseAPI;
  let memoryAPI;

  beforeEach(() => {
    baseAPI = {
      get: vi.fn().mockResolvedValue({}),
      post: vi.fn().mockResolvedValue(RECEIPT),
      put: vi.fn().mockResolvedValue({}),
      patch: vi.fn().mockResolvedValue({}),
      delete: vi.fn().mockResolvedValue(null)
    };
    memoryAPI = new MemoryAPI(baseAPI);
  });

  it('create should POST to /memory/add with snake_case params', async () => {
    await memoryAPI.create({ content: 'test', memoryType: 'semantic' });

    expect(baseAPI.post).toHaveBeenCalledWith('/memory/add', {
      content: 'test',
      memory_type: 'semantic',
      metadata: null,
      use_pipeline: true,
      profile_name: null,
      ...KEY
    });
  });

  it('create should pass conversationContext through as snake_case (SDK-CONSISTENCY-1 B2)', async () => {
    const ctx = { participants: ['alice', 'bob'], topic: 'project status' };
    await memoryAPI.create({ content: 'test', conversationContext: ctx });

    const body = baseAPI.post.mock.calls.at(-1)[1];
    expect(body.conversation_context).toEqual(ctx);
  });

  it('create should omit conversation_context when not provided (SDK-CONSISTENCY-1 B2)', async () => {
    await memoryAPI.create({ content: 'test' });
    const body = baseAPI.post.mock.calls.at(-1)[1];
    expect(body).not.toHaveProperty('conversation_context');
  });

  // ── SVC-EMBED-CONTROL-1 ────────────────────────────────────────────────
  it('create should omit embed when not provided', async () => {
    // The additive guarantee: an omitted option must not appear on the wire at
    // all. Sending embed:null would be a different request, and the server's
    // precedence check (`if embed is not None`) should never see the key.
    await memoryAPI.create({ content: 'test' });
    const body = baseAPI.post.mock.calls.at(-1)[1];
    expect(body).not.toHaveProperty('embed');
  });

  it('create should forward extractDecisions:false and omit it when unset', async () => {
    await memoryAPI.create({ content: 'test', extractDecisions: false });
    expect(baseAPI.post.mock.calls.at(-1)[1].extract_decisions).toBe(false);
    await memoryAPI.create({ content: 'test' });
    expect(baseAPI.post.mock.calls.at(-1)[1]).not.toHaveProperty('extract_decisions');
  });

  it('create should forward embed:false to suppress embedding', async () => {
    await memoryAPI.create({ content: 'test', usePipeline: false, embed: false });
    expect(baseAPI.post.mock.calls.at(-1)[1].embed).toBe(false);
  });

  it('create should forward embed:true to force embedding', async () => {
    await memoryAPI.create({ content: 'test', usePipeline: false, embed: true });
    expect(baseAPI.post.mock.calls.at(-1)[1].embed).toBe(true);
  });

  // ── SVC-SUPERSEDE-LINK-1 ───────────────────────────────────────────────
  it('supersedeLink should POST to /memory/{id}/supersede-link with the new id', async () => {
    await memoryAPI.supersedeLink('old-1', 'new-1', 'because');

    expect(baseAPI.post).toHaveBeenCalledWith('/memory/old-1/supersede-link', {
      new_item_id: 'new-1',
      reason: 'because'
    });
  });

  it('supersedeLink should default reason to null', async () => {
    await memoryAPI.supersedeLink('old-1', 'new-1');
    expect(baseAPI.post.mock.calls.at(-1)[1].reason).toBeNull();
  });

  it('supersedeLink should url-encode nothing it should not, and stay distinct from supersede', async () => {
    // The two routes differ by path only; a copy-paste that pointed
    // supersedeLink at /supersede would silently create a duplicate record.
    await memoryAPI.supersedeLink('old-1', 'new-1');
    const url = baseAPI.post.mock.calls.at(-1)[0];
    expect(url).toBe('/memory/old-1/supersede-link');
    expect(url).not.toMatch(/\/supersede$/);
  });

  it('get should normalize item_id to id', async () => {
    baseAPI.get.mockResolvedValue({ item_id: 'abc', content: 'hello' });

    const result = await memoryAPI.get('abc');

    expect(baseAPI.get).toHaveBeenCalledWith('/memory/abc');
    expect(result.id).toBe('abc');
  });

  it('list should build query string with params', async () => {
    await memoryAPI.list({ limit: 10, offset: 5, type: 'semantic' });

    expect(baseAPI.get).toHaveBeenCalledWith('/memory/list?limit=10&offset=5&memory_type=semantic');
    const call = baseAPI.get.mock.calls[0][0];
    expect(call).toContain('/memory/list?');
    expect(call).toContain('limit=10');
    expect(call).toContain('offset=5');
    expect(call).toContain('memory_type=semantic');
  });

  it.each([
    ['', true, ''],
    [null, false, null],
    [undefined, false, null],
  ])('matches Python list type presence for %s', async (type, present, value) => {
    await memoryAPI.list({ type });
    const params = new URLSearchParams(baseAPI.get.mock.calls[0][0].split('?')[1]);
    expect(params.has('memory_type')).toBe(present);
    expect(params.get('memory_type')).toBe(value);
  });

  it('list combines type and metadata filters and preserves the filtered total', async () => {
    const page = { items: [{ item_id: 'typed' }], total: 3, limit: 1, offset: 2 };
    baseAPI.get.mockResolvedValue(page);
    const result = await memoryAPI.list({ type: 'custom_record', metadataKey: 'topic', metadataValue: 'a&b', limit: 1, offset: 2 });
    const params = new URL(baseAPI.get.mock.calls[0][0], 'http://localhost').searchParams;
    expect(params.get('memory_type')).toBe('custom_record');
    expect(params.get('metadata_key')).toBe('topic');
    expect(params.get('metadata_value')).toBe('a&b');
    expect(params.get('offset')).toBe('2');
    expect(result).toEqual(page);
  });

  it('list should use defaults when no params provided', async () => {
    await memoryAPI.list();

    const call = baseAPI.get.mock.calls[0][0];
    expect(call).toContain('limit=50');
    expect(call).toContain('offset=0');
  });

  it('list should omit metadata filter params when not supplied', async () => {
    await memoryAPI.list({ limit: 10 });

    const call = baseAPI.get.mock.calls[0][0];
    expect(call).not.toContain('metadata_key');
    expect(call).not.toContain('metadata_value');
  });

  it('list should send metadata filter params when supplied', async () => {
    await memoryAPI.list({ metadataKey: 'bot_topic', metadataValue: 'ml-research' });

    expect(baseAPI.get).toHaveBeenCalledWith(
      '/memory/list?limit=50&offset=0&metadata_key=bot_topic&metadata_value=ml-research'
    );
  });

  it('list should send a dotted metadata key unchanged', async () => {
    // Translation to the flattened storage separator happens server-side.
    await memoryAPI.list({ metadataKey: 'profile.tier', metadataValue: 'pro' });

    // Parse rather than substring-match: `toContain('metadata_key=profile.tier')`
    // is also satisfied by `metadata_key=profile.tier_extra`.
    const call = baseAPI.get.mock.calls[0][0];
    const query = new URLSearchParams(call.split('?')[1]);
    expect(query.get('metadata_key')).toBe('profile.tier');
    expect(query.get('metadata_value')).toBe('pro');
  });

  it('list should URL-encode metadata values containing reserved characters', async () => {
    // The whole point of using URLSearchParams: a raw concatenation would let
    // these characters split the query string and silently change the request.
    await memoryAPI.list({ metadataKey: 'topic', metadataValue: 'a&b=c d#e' });

    const call = baseAPI.get.mock.calls[0][0];
    expect(call).toContain('metadata_value=a%26b%3Dc+d%23e');

    const query = new URLSearchParams(call.split('?')[1]);
    expect(query.get('metadata_value')).toBe('a&b=c d#e');
    expect(query.get('limit')).toBe('50');
  });

  it('list should URL-encode non-ASCII metadata values', async () => {
    await memoryAPI.list({ metadataKey: 'topic', metadataValue: 'café ☕' });

    const call = baseAPI.get.mock.calls[0][0];
    const query = new URLSearchParams(call.split('?')[1]);
    expect(query.get('metadata_value')).toBe('café ☕');
  });

  it('update should only include defined fields', async () => {
    await memoryAPI.update('id-1', { content: 'updated' });

    expect(baseAPI.patch).toHaveBeenCalledWith('/memory/id-1', { content: 'updated' });
  });

  it('update should send empty values as given, they remove a field', async () => {
    const metadata = { collection: null, place: '', map: {} };
    await memoryAPI.update('id-1', { metadata });

    expect(baseAPI.patch).toHaveBeenCalledWith('/memory/id-1', { metadata });
  });

  it('supersede should POST an append-only replacement contract', async () => {
    await memoryAPI.supersede('old-id', {
      content: 'Revised view',
      memoryType: 'opinion',
      metadata: { maya_self_origin: 'experience' },
      reason: 'New evidence'
    });

    expect(baseAPI.post).toHaveBeenCalledWith('/memory/old-id/supersede', {
      content: 'Revised view',
      memory_type: 'opinion',
      metadata: { maya_self_origin: 'experience' },
      reason: 'New evidence'
    });
  });

  it('delete should call DELETE /memory/:id', async () => {
    await memoryAPI.delete('id-1');
    expect(baseAPI.delete).toHaveBeenCalledWith('/memory/id-1');
  });

  it('search should POST with snake_case params', async () => {
    await memoryAPI.search('find this', { topK: 10, memoryType: 'working' });

    expect(baseAPI.post).toHaveBeenCalledWith('/memory/search', {
      query: 'find this',
      top_k: 10,
      enable_hybrid: true,
      memory_type: 'working'
    });
  });

  it('search should send reranker only when set', async () => {
    await memoryAPI.search('q', { reranker: 'none' });
    expect(baseAPI.post.mock.calls.at(-1)[1].reranker).toBe('none');

    await memoryAPI.search('q');
    expect(baseAPI.post.mock.calls.at(-1)[1]).not.toHaveProperty('reranker');
  });

  // PLAT-AUDITABLE-MEMORY-1 — as-of recall params + explain.
  it('search should map asOfDate/includeSuperseded to snake_case body fields', async () => {
    await memoryAPI.search('q', { asOfDate: '2026-01-01T00:00:00+00:00', includeSuperseded: true });

    const body = baseAPI.post.mock.calls.at(-1)[1];
    expect(body.as_of_date).toBe('2026-01-01T00:00:00+00:00');
    expect(body.include_superseded).toBe(true);
  });

  // CORE-ARCHIVED-RECALL-1 — the third lifecycle-visibility flag.
  it('search should map includeArchived to include_archived', async () => {
    await memoryAPI.search('q', { includeArchived: true });

    const body = baseAPI.post.mock.calls.at(-1)[1];
    expect(body.include_archived).toBe(true);
  });

  it('search should omit excludeSpeculative by default and map it when true', async () => {
    await memoryAPI.search('q');
    expect(baseAPI.post.mock.calls.at(-1)[1].exclude_speculative).toBeUndefined();

    await memoryAPI.search('q', { excludeSpeculative: true });
    expect(baseAPI.post.mock.calls.at(-1)[1].exclude_speculative).toBe(true);
  });

  // DEV-ONBOARD-FU-SCOPED-SEARCH-1: one row per accepted shape; empty or absent sends nothing.
  it.each([
    ['absent', undefined, undefined],
    ['null', null, undefined],
    ['empty', {}, undefined],
    ['equality', { customer_id: 'cus_8812' }, { customer_id: 'cus_8812' }],
    ['operator', { priority: { gte: 2 }, customer_id: 'c' }, { priority: { gte: 2 }, customer_id: 'c' }],
  ])('search maps metadataFilter (%s)', async (_name, metadataFilter, sent) => {
    await memoryAPI.search('billing plan', { metadataFilter });
    expect(baseAPI.post.mock.calls.at(-1)[1].metadata_filter).toEqual(sent);
  });

  // DEV-ONBOARD-FU-SCOPED-SEARCH-NEARMISS-1: only a plain object is a filter. Date, Map, arrays, class
  // instances and primitives all throw (a Date has no own keys, so it used to read as `{}` and send nothing).
  class CustomerFilter { constructor() { this.customer_id = 'cus_1'; } }
  it.each([
    ['array', [['customer_id', 'c']]],
    ['string', 'cus_1'],
    ['number', 5],
    ['boolean', true],
    ['Date', new Date(0)],
    ['Map', new Map([['customer_id', 'c']])],
    ['class instance', new CustomerFilter()],
  ])(
    'search refuses a non-plain-object metadataFilter (%s) before any request',
    async (_name, metadataFilter) => {
      const before = baseAPI.post.mock.calls.length;
      await expect(memoryAPI.search('q', { metadataFilter })).rejects.toThrow('metadataFilter must be an object');
      expect(baseAPI.post.mock.calls.length).toBe(before);
    },
  );

  // One row per near-miss option name (`filters` is the review probe P1 shape).
  it.each([
    'filters', 'filter', 'metadata_filter', 'metadata_filters', 'metadataFilters', 'where', 'meta_filter',
  ].map((name) => [name]))('search throws on the near-miss option %s before any request', async (name) => {
    const before = baseAPI.post.mock.calls.length;
    const call = () => memoryAPI.search('q', { [name]: { customer_id: 'cus_1' } });
    await expect(call()).rejects.toThrow(`Unknown search option '${name}'`);
    await expect(call()).rejects.toThrow("named 'metadataFilter'");
    expect(baseAPI.post.mock.calls.length).toBe(before);
  });

  it('search should omit every lifecycle flag when false', async () => {
    // Send-only-when-true: keeps the body minimal, and keeps an older server
    // that predates a flag from rejecting an unknown field.
    await memoryAPI.search('q');

    const body = baseAPI.post.mock.calls.at(-1)[1];
    expect(body.include_superseded).toBeUndefined();
    expect(body.include_retracted).toBeUndefined();
    expect(body.include_archived).toBeUndefined();
  });

  it('search should serialize a Date asOfDate to ISO', async () => {
    await memoryAPI.search('q', { asOfDate: new Date(Date.UTC(2026, 0, 1)) });

    const body = baseAPI.post.mock.calls.at(-1)[1];
    expect(body.as_of_date).toBe('2026-01-01T00:00:00.000Z');
  });

  it('search should omit as-of params when not set', async () => {
    await memoryAPI.search('q');

    const body = baseAPI.post.mock.calls.at(-1)[1];
    expect(body).not.toHaveProperty('as_of_date');
    expect(body).not.toHaveProperty('include_superseded');
  });

  it('explain should GET /memory/{id}/explain and pass the body through', async () => {
    const payload = {
      item: { id: 'm1' },
      versions: [],
      supersession: [],
      lineage_roots: ['m1'],
      decision_provenance: { self: null, citing_decisions: [] },
      status_flags: { has_version_chain: false, resolution_errors: [] },
      chain_verified: null
    };
    baseAPI.get.mockResolvedValue(payload);

    const result = await memoryAPI.explain('m1');

    expect(baseAPI.get).toHaveBeenCalledWith('/memory/m1/explain');
    expect(result).toEqual(payload);
  });

  it('explain should URL-encode the memory id', async () => {
    await memoryAPI.explain('id with/slash');
    expect(baseAPI.get).toHaveBeenCalledWith('/memory/id%20with%2Fslash/explain');
  });

  // CORE-EXPERTISE-1 Phase 4a — expertise flag toggles typed-dict response shape.
  it('search should pass expertise=true through to body', async () => {
    baseAPI.post.mockResolvedValueOnce({
      results: { decision: [], constraint: [], learned: [], opinion: [], reasoning: [], observation: [] }
    });
    const result = await memoryAPI.search('auth', { topK: 5, expertise: true });

    expect(baseAPI.post).toHaveBeenCalledWith('/memory/search', {
      query: 'auth',
      top_k: 5,
      enable_hybrid: true,
      expertise: true
    });
    expect(result).toHaveProperty('results');
    expect(Object.keys(result.results)).toEqual(
      expect.arrayContaining(['decision', 'constraint', 'learned', 'opinion', 'reasoning', 'observation'])
    );
  });

  it('search should omit expertise when not set (default flat list)', async () => {
    await memoryAPI.search('plain query');
    const callBody = baseAPI.post.mock.calls.at(-1)[1];
    expect(callBody).not.toHaveProperty('expertise');
  });

  // RECALL-CITATIONS-1 — cite flag wraps response { results, citations }
  it('search should pass cite=true through to body', async () => {
    const wrapped = {
      results: [
        { item_id: 'id-1', content: 'alpha', memory_type: 'semantic', score: 0.9 }
      ],
      citations: [
        { n: 1, item_id: 'id-1', item_type: 'semantic', preview: 'alpha', score: 0.9, footnote_marker: '[^1]' }
      ]
    };
    baseAPI.post.mockResolvedValueOnce(wrapped);
    const result = await memoryAPI.search('anything', { topK: 5, cite: true });
    expect(baseAPI.post).toHaveBeenCalledWith('/memory/search', {
      query: 'anything',
      top_k: 5,
      enable_hybrid: true,
      cite: true,
    });
    expect(result).toHaveProperty('results');
    expect(result).toHaveProperty('citations');
    expect(result.citations).toHaveLength(1);
    expect(result.citations[0].footnote_marker).toBe('[^1]');
  });

  it('search should omit cite when not set', async () => {
    await memoryAPI.search('plain query');
    const callBody = baseAPI.post.mock.calls.at(-1)[1];
    expect(callBody).not.toHaveProperty('cite');
  });

  // NEURO-1d — consolidationFirst surfaces a consolidated summary above its scattered sources.
  it('search should pass consolidationFirst=true through to body', async () => {
    await memoryAPI.search('what is known about X', { topK: 5, consolidationFirst: true });
    expect(baseAPI.post).toHaveBeenCalledWith('/memory/search', {
      query: 'what is known about X',
      top_k: 5,
      enable_hybrid: true,
      consolidation_first: true,
    });
  });

  // CORE-CONSOLIDATE-1 — includeConsolidated surfaces consolidated source memories.
  it('search should pass includeConsolidated=true through to body', async () => {
    await memoryAPI.search('X', { topK: 5, includeConsolidated: true });
    expect(baseAPI.post).toHaveBeenCalledWith('/memory/search', {
      query: 'X',
      top_k: 5,
      enable_hybrid: true,
      include_consolidated: true,
    });
  });

  it('search should omit consolidation params when not set', async () => {
    await memoryAPI.search('plain query');
    const callBody = baseAPI.post.mock.calls.at(-1)[1];
    expect(callBody).not.toHaveProperty('consolidation_first');
    expect(callBody).not.toHaveProperty('include_consolidated');
  });

  it('ingest should POST to /memory/ingest', async () => {
    await memoryAPI.ingest('raw content', { extractorName: 'llm' });

    expect(baseAPI.post).toHaveBeenCalledWith('/memory/ingest', {
      content: 'raw content',
      profile_name: null,
      extractor_name: 'llm',
      context: {},
      ...KEY
    });
  });

  it('searchAdvanced should POST with algorithm params', async () => {
    await memoryAPI.searchAdvanced('query', { algorithm: 'query_traversal', maxResults: 20 });

    expect(baseAPI.post).toHaveBeenCalledWith('/memory/search/advanced', {
      query: 'query',
      algorithm: 'query_traversal',
      max_results: 20,
      use_ssg: true
    });
  });

  it('getSummary should GET /memory/summary', async () => {
    await memoryAPI.getSummary();
    expect(baseAPI.get).toHaveBeenCalledWith('/memory/summary');
  });

  it('link should POST to /memory/link', async () => {
    await memoryAPI.link('src-1', 'tgt-1', 'SUPPORTS');

    expect(baseAPI.post).toHaveBeenCalledWith('/memory/link', {
      source_id: 'src-1',
      target_id: 'tgt-1',
      link_type: 'SUPPORTS'
    });
  });

  it('getHistory should build temporal URL', async () => {
    await memoryAPI.getHistory('item-1', { limit: 50 });

    expect(baseAPI.get).toHaveBeenCalledWith('/memory/temporal/item-1/history?limit=50');
    const call = baseAPI.get.mock.calls[0][0];
    expect(call).toContain('/memory/temporal/item-1/history?limit=50');
  });

  it('runClustering should POST with params', async () => {
    await memoryAPI.runClustering(0.2, true);

    expect(baseAPI.post).toHaveBeenCalledWith('/memory/clustering/run?distance_threshold=0.2&dry_run=true');
    const call = baseAPI.post.mock.calls[0][0];
    expect(call).toContain('distance_threshold=0.2');
    expect(call).toContain('dry_run=true');
  });

  it('clearAll should DELETE with nuclear flag', async () => {
    await memoryAPI.clearAll(true);

    expect(baseAPI.delete).toHaveBeenCalledWith('/memory/clear-all?nuclear=true');
  });

  // CORE-MEMORY-DYNAMICS-1 M1a — getWorkingContext
  it('getWorkingContext should POST to /memory/context with snake_case body', async () => {
    await memoryAPI.getWorkingContext('s1', 'hello');

    expect(baseAPI.post).toHaveBeenCalledWith('/memory/context', {
      session_id: 's1',
      query: 'hello',
      k: 20,
    });
  });

  it('getWorkingContext should include max_tokens and strategy when set', async () => {
    await memoryAPI.getWorkingContext('s1', 'hello', { k: 10, maxTokens: 500, strategy: 'fast:recency' });

    expect(baseAPI.post).toHaveBeenCalledWith('/memory/context', {
      session_id: 's1',
      query: 'hello',
      k: 10,
      max_tokens: 500,
      strategy: 'fast:recency',
    });
  });

  it('getWorkingContext should omit optional params when null', async () => {
    await memoryAPI.getWorkingContext('s1', 'hello', { k: 5, maxTokens: null, strategy: null });

    expect(baseAPI.post).toHaveBeenCalledWith('/memory/context', {
      session_id: 's1',
      query: 'hello',
      k: 5,
    });
  });

  it('getWorkingContext should omit optional params when undefined (not just null)', async () => {
    // The JS method uses `!== null && !== undefined` — both paths must omit.
    await memoryAPI.getWorkingContext('s1', 'hello', { k: 5, maxTokens: undefined, strategy: undefined });

    expect(baseAPI.post).toHaveBeenCalledWith('/memory/context', {
      session_id: 's1',
      query: 'hello',
      k: 5,
    });
  });

  it('getWorkingContext should return response pass-through', async () => {
    const mockResponse = {
      decision_id: 'abc',
      items: [],
      drift_warnings: [],
      strategy_used: 'fast:recency',
      tokens_used: 0,
      tokens_budget: null,
      deprecation: null,
    };
    baseAPI.post.mockResolvedValueOnce(mockResponse);

    const result = await memoryAPI.getWorkingContext('s1', 'hello');
    expect(result).toEqual(mockResponse);
  });

  describe('feedback (SDK-CONSISTENCY-1 B1)', () => {
    it('should POST item_ids and outcome in the new contract shape', async () => {
      await memoryAPI.feedback(['id-1', 'id-2'], 'helpful');

      expect(baseAPI.post).toHaveBeenCalledWith('/memory/feedback', {
        item_ids: ['id-1', 'id-2'],
        outcome: 'helpful',
      });
    });

    it('should include query when provided', async () => {
      await memoryAPI.feedback(['id-1'], 'misleading', 'what is jwt?');

      expect(baseAPI.post).toHaveBeenCalledWith('/memory/feedback', {
        item_ids: ['id-1'],
        outcome: 'misleading',
        query: 'what is jwt?',
      });
    });

    it('should omit query when null/undefined', async () => {
      await memoryAPI.feedback(['id-1'], 'neutral');

      const body = baseAPI.post.mock.calls.at(-1)[1];
      expect(body).not.toHaveProperty('query');
    });
  });

  describe('endpoint paths', () => {
    it('getLineage should GET exact lineage path', async () => {
      await memoryAPI.getLineage('id-1');

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/id-1/lineage');
    });

    it('getLinks should GET exact links path', async () => {
      await memoryAPI.getLinks('id-1');

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/id-1/links');
    });

    it('searchByMetadata should GET exact metadata lookup path', async () => {
      await memoryAPI.searchByMetadata('source', 'chat', { memoryType: 'semantic' });

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/by-metadata?metadata_key=source&metadata_value=chat&limit=25&memory_type=semantic');
    });

    it('searchByMetadata should include default limit=25 when omitted', async () => {
      await memoryAPI.searchByMetadata('source', 'chat');

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/by-metadata?metadata_key=source&metadata_value=chat&limit=25');
    });

    it('getNeighbors should GET exact neighbors path', async () => {
      await memoryAPI.getNeighbors('id-1');

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/id-1/neighbors');
    });

    it('ingestConversation should POST exact conversation ingest path and body', async () => {
      await memoryAPI.ingestConversation([{ role: 'user', content: 'hello' }], {
        conversationId: 'conv-1',
        turnsPerChunk: 10
      });

      expect(baseAPI.post).toHaveBeenCalledWith('/memory/ingest/conversation', {
        turns: [{ role: 'user', content: 'hello' }],
        turns_per_chunk: 10,
        max_chunk_chars: 12000,
        max_concurrent: 4,
        conversation_id: 'conv-1',
        ...KEY
      });
    });

    it('importChatExport should POST multipart form data to the chat-export path', async () => {
      const file = new File([JSON.stringify([])], 'export.zip', { type: 'application/zip' });
      await memoryAPI.importChatExport(file, { sourceFormat: 'claude', maxConversations: 5 });

      expect(baseAPI.post).toHaveBeenCalledTimes(1);
      const [path, body] = baseAPI.post.mock.calls[0];
      expect(path).toBe('/memory/import/chat-export');
      expect(body).toBeInstanceOf(FormData);
      expect(body.get('source_format')).toBe('claude');
      expect(body.get('max_conversations')).toBe('5');
      expect(body.get('file')).toBeInstanceOf(File);
      expect(body.get('file').name).toBe('export.zip');
      expect(body.get('file').size).toBe(file.size);
      expect([...body.keys()]).toEqual(['file', 'source_format', 'max_conversations']);
    });

    it('importChatExport should default to auto-detection and a 25-conversation cap', async () => {
      const file = new File(['[]'], 'conversations.json', { type: 'application/json' });
      await memoryAPI.importChatExport(file);

      const [, body] = baseAPI.post.mock.calls[0];
      expect(body.get('source_format')).toBe('auto');
      expect(body.get('max_conversations')).toBe('25');
    });

    it('chatExportFormats should GET the exact formats path', async () => {
      await memoryAPI.chatExportFormats();

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/import/chat-export/formats');
    });

    it('ingestDocument posts only the service fields in snake_case', async () => {
      const context = { origin: 'import:obsidian' };
      await memoryAPI.ingestDocument('https://example.com/document.pdf', {
        sourceType: 'pdf', chunkSize: 1200, chunkStrategy: 'sentence',
        reference: false, context, title: 'Ignored'
      });

      expect(baseAPI.post).toHaveBeenCalledTimes(1);
      expect(baseAPI.post).toHaveBeenCalledWith('/memory/ingest/document', {
        source: 'https://example.com/document.pdf',
        source_type: 'pdf',
        chunk_size: 1200,
        chunk_strategy: 'sentence',
        reference: false,
        context,
        ...KEY
      });
    });

    it('ingestDocument posts only source when options are omitted', async () => {
      await memoryAPI.ingestDocument('http://example.com/document');
      expect(baseAPI.post).toHaveBeenCalledWith('/memory/ingest/document', {
        source: 'http://example.com/document',
        ...KEY
      });
    });

    it('ingestDocument accepts the legacy content form and warns only once', async () => {
      const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        await memoryAPI.ingestDocument('document text', {
          source: 'https://example.com/one', title: 'Ignored', chunkStrategy: 'paragraph'
        });
        await memoryAPI.ingestDocument('more text', { source: 'https://example.com/two' });

        expect(baseAPI.post).toHaveBeenNthCalledWith(1, '/memory/ingest/document', {
          source: 'https://example.com/one', chunk_strategy: 'paragraph', ...KEY
        });
        expect(baseAPI.post).toHaveBeenNthCalledWith(2, '/memory/ingest/document', {
          source: 'https://example.com/two', ...KEY
        });
        expect(warning).toHaveBeenCalledTimes(1);
        expect(warning).toHaveBeenCalledWith(expect.stringContaining('content and title are ignored'));
      } finally {
        warning.mockRestore();
      }
    });

    it.each([
      ['document text', undefined],
      ['document text', { source: 'upload' }],
      ['ftp://example.com/document', undefined],
      [42, undefined],
      ['https://', undefined]
    ])('ingestDocument rejects a non-HTTP(S) source without posting', async (source, options) => {
      await expect(memoryAPI.ingestDocument(source, options)).rejects.toThrow(
        'ingestDocument source must be an http:// or https:// URL string'
      );
      expect(baseAPI.post).not.toHaveBeenCalled();
    });

    it('codeIndex should POST exact code index path and body', async () => {
      const entities = [{ name: 'parse', entity_type: 'function', file_path: 'src/parser.js', line_number: 1 }];
      const relations = [{ source_id: 'module', target_id: 'parse', relation_type: 'DEFINES' }];
      await memoryAPI.codeIndex({ repo: 'sdk', entities, relations, commitHash: 'abc123' });

      expect(baseAPI.post).toHaveBeenCalledWith('/memory/code/index', {
        repo: 'sdk',
        entities,
        relations,
        commit_hash: 'abc123'
      });
      const body = baseAPI.post.mock.calls[0][1];
      expect(Object.keys(body)).toEqual(['repo', 'entities', 'relations', 'commit_hash']);
      expect(body).not.toHaveProperty('path');
      expect(body).not.toHaveProperty('commit');
    });

    it('codeIndex defaults optional fields and validates required inputs', async () => {
      await memoryAPI.codeIndex({ repo: 'sdk', entities: [] });
      expect(baseAPI.post).toHaveBeenCalledWith('/memory/code/index', {
        repo: 'sdk', entities: [], relations: [], commit_hash: null
      });
      baseAPI.post.mockClear();

      await expect(memoryAPI.codeIndex({ repo: ' ', entities: [] })).rejects.toThrow('repo must be a non-empty string');
      await expect(memoryAPI.codeIndex({ repo: 'sdk', entities: {} })).rejects.toThrow('entities must be an array');
      expect(baseAPI.post).not.toHaveBeenCalled();
    });

    it('codeSearch should GET exact code search path', async () => {
      await memoryAPI.codeSearch('MemoryAPI', { entityType: 'class', repo: 'sdk', limit: 5, semantic: true });

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/code/search?query=MemoryAPI&limit=5&semantic=true&entity_type=class&repo=sdk');
    });

    it('codeContext should GET exact code context path', async () => {
      await memoryAPI.codeContext('MemoryAPI', { repo: 'sdk' });

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/code/context?entity_name=MemoryAPI&repo=sdk');
    });

    it('codeDeadCode should GET exact dead-code path', async () => {
      await memoryAPI.codeDeadCode('smart memory/sdk');

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/code/dead-code?repo=smart%20memory%2Fsdk');
    });

    it('codeDeadCode should send U6 options only when set', async () => {
      await memoryAPI.codeDeadCode('sdk', {});
      expect(baseAPI.get).toHaveBeenLastCalledWith('/memory/code/dead-code?repo=sdk');

      await memoryAPI.codeDeadCode('sdk', { includeExported: true });
      expect(baseAPI.get).toHaveBeenLastCalledWith('/memory/code/dead-code?repo=sdk&include_exported=true');

      await memoryAPI.codeDeadCode('sdk', { productionOnly: true });
      expect(baseAPI.get).toHaveBeenLastCalledWith('/memory/code/dead-code?repo=sdk&production_only=true');

      await memoryAPI.codeDeadCode('sdk', { includeExported: true, productionOnly: true });
      expect(baseAPI.get).toHaveBeenLastCalledWith(
        '/memory/code/dead-code?repo=sdk&include_exported=true&production_only=true'
      );
    });

    it('codeDependencies should GET exact dependencies path', async () => {
      await memoryAPI.codeDependencies('MemoryAPI', { direction: 'out', repo: 'sdk' });

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/code/dependencies?entity_name=MemoryAPI&direction=out&repo=sdk');
    });

    it('codeIndex sends repo_identity only when given (CODE-INDEXER-HARDEN-1)', async () => {
      await memoryAPI.codeIndex({ repo: 'sdk', entities: [], repoIdentity: 'remote:github.com/acme/sdk' });
      expect(baseAPI.post).toHaveBeenCalledWith('/memory/code/index', {
        repo: 'sdk', entities: [], relations: [], commit_hash: null, repo_identity: 'remote:github.com/acme/sdk'
      });
    });

    it('codeContext and codeDependencies pass file_path and item_id disambiguators', async () => {
      await memoryAPI.codeContext('helper', { repo: 'sdk', filePath: 'b.py', itemId: 'code::sdk::b.py::helper' });
      expect(baseAPI.get).toHaveBeenCalledWith(
        '/memory/code/context?entity_name=helper&repo=sdk&file_path=b.py&item_id=code%3A%3Asdk%3A%3Ab.py%3A%3Ahelper'
      );
      await memoryAPI.codeDependencies('helper', { direction: 'both', filePath: 'b.py' });
      expect(baseAPI.get).toHaveBeenCalledWith('/memory/code/dependencies?entity_name=helper&direction=both&file_path=b.py');
    });

    it.each([
      ['codeContext', { filePath: 'a.py' }, '/memory/code/context?entity_name=a.helper&repo=sdk&file_path=a.py'],
      ['codeContext', { itemId: 'code::sdk::a.py::a.helper' }, '/memory/code/context?entity_name=a.helper&repo=sdk&item_id=code%3A%3Asdk%3A%3Aa.py%3A%3Aa.helper'],
      ['codeDependencies', { filePath: 'a.py' }, '/memory/code/dependencies?entity_name=a.helper&direction=both&repo=sdk&file_path=a.py'],
      ['codeDependencies', { itemId: 'code::sdk::a.py::a.helper' }, '/memory/code/dependencies?entity_name=a.helper&direction=both&repo=sdk&item_id=code%3A%3Asdk%3A%3Aa.py%3A%3Aa.helper']
    ])('%s forwards each independent root selector', async (method, selector, expectedURL) => {
      await memoryAPI[method]('a.helper', { repo: 'sdk', ...selector });
      expect(baseAPI.get).toHaveBeenCalledWith(expectedURL);
    });

    it('getPlan should GET exact plan path', async () => {
      await memoryAPI.getPlan('plan-1');

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/plans/plan-1');
    });

    it('updatePlanTask should PATCH exact plan task path and body', async () => {
      await memoryAPI.updatePlanTask('plan-1', { taskId: 'task-1', status: 'done' });

      expect(baseAPI.patch).toHaveBeenCalledWith('/memory/plans/plan-1/task', {
        task_id: 'task-1',
        status: 'done'
      });
    });

    it('completePlan should POST exact complete plan path and body', async () => {
      await memoryAPI.completePlan('plan-1', { graduate: true });

      expect(baseAPI.post).toHaveBeenCalledWith('/memory/plans/plan-1/complete', {
        graduate: true
      });
    });

    it('failPlan should POST exact fail plan path and body', async () => {
      await memoryAPI.failPlan('plan-1', 'blocked');

      expect(baseAPI.post).toHaveBeenCalledWith('/memory/plans/plan-1/fail', {
        reason: 'blocked'
      });
    });

    it('enrich should POST exact enrich path and body', async () => {
      await memoryAPI.enrich('item-1', ['grounding']);

      expect(baseAPI.post).toHaveBeenCalledWith('/memory/item-1/enrich', {
        item_id: 'item-1',
        routines: ['grounding']
      });
    });

    it('personalize should POST exact personalize path and body', async () => {
      await memoryAPI.personalize({ role: 'dev' }, { tone: 'direct' });

      expect(baseAPI.post).toHaveBeenCalledWith('/memory/personalize', {
        traits: { role: 'dev' },
        preferences: { tone: 'direct' }
      });
    });

    it('ground should POST exact ground path and body', async () => {
      await memoryAPI.ground('item-1', 'https://example.com', { source: 'manual' });

      expect(baseAPI.post).toHaveBeenCalledWith('/memory/item-1/ground', {
        item_id: 'item-1',
        source_url: 'https://example.com',
        validation: { source: 'manual' }
      });
    });

    it('timeTravel should GET exact temporal-at path', async () => {
      await memoryAPI.timeTravel('2026-01-01T00:00:00Z', { query: 'auth', limit: 10 });

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/temporal/at/2026-01-01T00:00:00Z?limit=10&query=auth');
    });

    it('getItemAtTime should GET exact temporal item path', async () => {
      await memoryAPI.getItemAtTime('item-1', '2026-01-01');

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/temporal/item-1/at/2026-01-01');
    });

    it('getChanges should GET exact changes path', async () => {
      await memoryAPI.getChanges('item-1', { since: '2026-01-01', until: '2026-01-02', changeType: 'update' });

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/temporal/item-1/changes?since=2026-01-01&until=2026-01-02&change_type=update');
    });

    it('compareVersions should POST exact compare path', async () => {
      await memoryAPI.compareVersions('item-1', 1, 2);

      expect(baseAPI.post).toHaveBeenCalledWith('/memory/temporal/item-1/compare?v1=1&v2=2');
    });

    it('rollback should POST exact rollback path', async () => {
      await memoryAPI.rollback('item-1', { toVersion: 3 });

      expect(baseAPI.post).toHaveBeenCalledWith('/memory/temporal/item-1/rollback?to_version=3');
    });

    it('getClusteringStats should GET exact clustering stats path', async () => {
      await memoryAPI.getClusteringStats();

      expect(baseAPI.get).toHaveBeenCalledWith('/memory/clustering/stats');
    });
  });
});

describe('MemoryAPI — item ids are URL-encoded (SDK-PATH-ENCODE-1)', () => {
  let baseAPI;
  let memoryAPI;

  beforeEach(() => {
    baseAPI = {
      get: vi.fn().mockResolvedValue({}),
      post: vi.fn().mockResolvedValue({}),
      put: vi.fn().mockResolvedValue({}),
      patch: vi.fn().mockResolvedValue({}),
      delete: vi.fn().mockResolvedValue(null)
    };
    memoryAPI = new MemoryAPI(baseAPI);
  });

  // An item id is caller data. Interpolated raw, one containing a slash walks
  // out of /memory/{id} and addresses a different route entirely — `../../` is
  // the obvious case, but so is any id that legitimately contains a slash, which
  // would silently 404 instead of being looked up. `explain()` already encoded;
  // these did not, which is what makes it an oversight rather than a convention.
  const EVIL = 'a/../../evil';
  const ENCODED = 'a%2F..%2F..%2Fevil';

  it.each([
    ['get', () => memoryAPI.get(EVIL), 'get', `/memory/${ENCODED}`],
    ['update', () => memoryAPI.update(EVIL, { content: 'x' }), 'patch', `/memory/${ENCODED}`],
    ['delete', () => memoryAPI.delete(EVIL), 'delete', `/memory/${ENCODED}`],
    ['supersede', () => memoryAPI.supersede(EVIL, { content: 'x' }), 'post', `/memory/${ENCODED}/supersede`],
    ['supersedeLink', () => memoryAPI.supersedeLink(EVIL, 'new'), 'post', `/memory/${ENCODED}/supersede-link`],
    ['getLineage', () => memoryAPI.getLineage(EVIL), 'get', `/memory/${ENCODED}/lineage`],
    ['getLinks', () => memoryAPI.getLinks(EVIL), 'get', `/memory/${ENCODED}/links`],
    ['getNeighbors', () => memoryAPI.getNeighbors(EVIL), 'get', `/memory/${ENCODED}/neighbors`],
    ['explain', () => memoryAPI.explain(EVIL), 'get', `/memory/${ENCODED}/explain`],
    ['enrich', () => memoryAPI.enrich(EVIL), 'post', `/memory/${ENCODED}/enrich`],
    ['ground', () => memoryAPI.ground(EVIL, 'https://example.test'), 'post', `/memory/${ENCODED}/ground`]
  ])('%s encodes the id into a single path segment', async (_name, call, method, expected) => {
    await call();
    expect(baseAPI[method].mock.calls.at(-1)[0]).toBe(expected);
  });
});


describe('list grounding policy', () => {
  it.each([true, false])('forwards explicit %s and retains resolved policy', async (value) => {
    const envelope = { items: [], total: 0, limit: 50, offset: 0,
      policy: { include_grounding: value, source: 'request' } };
    const api = { get: vi.fn().mockResolvedValue(envelope) };
    const result = await new MemoryAPI(api).list({ includeGrounding: value });
    const params = new URL(api.get.mock.calls[0][0], 'https://example.test').searchParams;
    expect(params.get('include_grounding')).toBe(String(value));
    expect(result).toEqual(envelope);
  });

  it.each([null, undefined])('omits %s to inherit workspace policy', async (value) => {
    const envelope = { items: [], total: 0, limit: 50, offset: 0,
      policy: { include_grounding: true, source: 'workspace' } };
    const api = { get: vi.fn().mockResolvedValue(envelope) };
    expect(await new MemoryAPI(api).list({ includeGrounding: value })).toEqual(envelope);
    expect(api.get.mock.calls[0][0]).not.toContain('include_grounding');
  });
});

describe('list exclude_node_category and q (SVC-LIST-EXCLUDE-ENTITY-1)', () => {
  const query = (api) => new URL(api.get.mock.calls[0][0], 'https://example.test').searchParams;
  const makeApi = () => ({ get: vi.fn().mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 }) });

  // One row per input shape; `expected` is the exact query string after `?`.
  it.each([
    ['omitted', {}, 'limit=50&offset=0'],
    ['null and undefined', { excludeNodeCategory: null, q: undefined }, 'limit=50&offset=0'],
    ['empty array sends nothing', { excludeNodeCategory: [] }, 'limit=50&offset=0'],
    ['one category', { excludeNodeCategory: ['entity'] }, 'limit=50&offset=0&exclude_node_category=entity'],
    ['bare string is one value', { excludeNodeCategory: 'entity' }, 'limit=50&offset=0&exclude_node_category=entity'],
    ['several categories repeat the param in order', { excludeNodeCategory: ['entity', 'grounding'] },
      'limit=50&offset=0&exclude_node_category=entity&exclude_node_category=grounding'],
    ['q only', { q: 'robot arm' }, 'limit=50&offset=0&q=robot+arm'],
    ['q with reserved characters is encoded', { q: 'a&b=c#d' }, 'limit=50&offset=0&q=a%26b%3Dc%23d'],
    ['order desc', { order: 'desc' }, 'limit=50&offset=0&order=desc'],
    ['order asc is sent explicitly', { order: 'asc' }, 'limit=50&offset=0&order=asc'],
    ['order null and undefined omit the param', { order: null }, 'limit=50&offset=0'],
    ['unknown order is sent untouched for the server to 422', { order: 'newest' }, 'limit=50&offset=0&order=newest'],
    ['both, alongside type, metadata and grounding', {
      type: 'semantic', metadataKey: 'topic', metadataValue: 'x', includeGrounding: false,
      excludeNodeCategory: ['entity'], q: 'arm', order: 'desc',
    }, 'limit=50&offset=0&memory_type=semantic&metadata_key=topic&metadata_value=x&include_grounding=false'
      + '&exclude_node_category=entity&q=arm&order=desc'],
  ])('%s', async (_name, options, expected) => {
    const api = makeApi();
    await new MemoryAPI(api).list(options);
    expect(api.get).toHaveBeenCalledWith(`/memory/list?${expected}`);
  });

  it('sends 21 categories and a 201-character q untouched, so the server 422s instead of a silent truncation', async () => {
    const api = makeApi();
    const categories = Array.from({ length: 21 }, (_, i) => `c${i}`);
    await new MemoryAPI(api).list({ excludeNodeCategory: categories, q: 'x'.repeat(201) });
    expect(query(api).getAll('exclude_node_category')).toEqual(categories);
    expect(query(api).get('q')).toHaveLength(201);
  });

  it('returns the filtered envelope unchanged', async () => {
    const page = { items: [{ item_id: 'm1' }], total: 7, limit: 50, offset: 0,
      policy: { include_grounding: false, source: 'env' } };
    const api = { get: vi.fn().mockResolvedValue(page) };
    expect(await new MemoryAPI(api).list({ excludeNodeCategory: ['entity'] })).toEqual(page);
  });
});


// SVC-LIST-SKIPPED-ROWS-EXPOSE-1: the envelope is returned as sent, so `skipped_rows` surfaces and an old server's
// envelope (key missing) is not given a fabricated 0.
describe('list skipped_rows', () => {
  const rows = [
    ['two unreadable rows', { skipped_rows: 2 }, 2],
    ['clean page', { skipped_rows: 0 }, 0],
    ['old server, key missing', {}, undefined],
  ];
  it.each(rows)('%s', async (_label, extra, expected) => {
    const envelope = { items: [], total: 0, limit: 50, offset: 0, ...extra };
    const api = { get: vi.fn().mockResolvedValue(envelope) };
    const result = await new MemoryAPI(api).list();
    expect(result).toEqual(envelope);
    expect(result.skipped_rows).toBe(expected);
    expect('skipped_rows' in result).toBe(expected !== undefined);
  });
});
