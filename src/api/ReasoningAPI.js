/**
 * Reasoning API - Assertion challenging, conflict resolution, and symbolic reasoning.
 *
 * Covers all endpoints from reasoning.py:
 *   POST /memory/reasoning/challenge
 *   POST /memory/reasoning/resolve
 *   GET  /memory/reasoning/conflicts
 *   GET  /memory/reasoning/low-confidence
 *   GET  /memory/reasoning/confidence-history/{item_id}
 *   POST /memory/reasoning/query
 *   POST /memory/reasoning/proof
 *   POST /memory/reasoning/fuzzy-confidence
 *   GET  /memory/reasoning/reviews
 *   GET  /memory/reasoning/reviews/{review_id}
 *   POST /memory/reasoning/reviews/{review_id}/settle
 */
export class ReasoningAPI {
  constructor(baseAPI) {
    this.api = baseAPI;
  }

  // === ASSERTION CHALLENGING ===

  /**
   * Challenge an assertion against existing knowledge.
   * @param {Object} params
   * @param {string} params.assertion
   * @param {string} [params.memoryType='semantic']
   * @param {boolean} [params.useLlm=true]
   */
  async challenge({ assertion, memoryType = 'semantic', useLlm = true }) {
    return this.api.post('/memory/reasoning/challenge', {
      assertion,
      memory_type: memoryType,
      use_llm: useLlm
    });
  }

  /**
   * Resolve a conflict between assertions.
   * @param {Object} params
   * @param {string} params.existingItemId
   * @param {string} params.newFact
   * @param {boolean} [params.autoResolve=true]
   * @param {string} [params.strategy]
   * @param {boolean} [params.useWikipedia=true]
   * @param {boolean} [params.useLlm=true]
   */
  async resolve({ existingItemId, newFact, autoResolve = true, strategy = null, useWikipedia = true, useLlm = true }) {
    return this.api.post('/memory/reasoning/resolve', {
      existing_item_id: existingItemId,
      new_fact: newFact,
      auto_resolve: autoResolve,
      strategy,
      use_wikipedia: useWikipedia,
      use_llm: useLlm
    });
  }

  // === CONFLICT QUERIES ===

  /**
   * List memory items that have unresolved conflicts.
   * @param {Object} [options]
   * @param {boolean} [options.needsReview=true]
   * @param {number} [options.limit=50]
   */
  async listConflicts({ needsReview = true, limit = 50 } = {}) {
    return this.api.get(`/memory/reasoning/conflicts?needs_review=${needsReview}&limit=${limit}`);
  }

  /**
   * Get items with confidence below threshold.
   * @param {Object} [options]
   * @param {number} [options.threshold=0.5]
   * @param {number} [options.limit=50]
   */
  async getLowConfidence({ threshold = 0.5, limit = 50 } = {}) {
    return this.api.get(`/memory/reasoning/low-confidence?threshold=${threshold}&limit=${limit}`);
  }

  /**
   * Get confidence decay history for a specific item.
   * @param {string} itemId
   */
  async getConfidenceHistory(itemId) {
    return this.api.get(`/memory/reasoning/confidence-history/${itemId}`);
  }

  // === SYMBOLIC REASONING ===

  /**
   * Route a query through the symbolic/semantic router.
   * @param {string} query
   * @param {number} [topK=10]
   */
  async query(query, topK = 10) {
    return this.api.post('/memory/reasoning/query', {
      query,
      top_k: topK
    });
  }

  /**
   * Build an auditable proof tree for a decision.
   * @param {string} decisionId
   * @param {number} [maxDepth=5]
   */
  async proof(decisionId, maxDepth = 5) {
    return this.api.post('/memory/reasoning/proof', {
      decision_id: decisionId,
      max_depth: maxDepth
    });
  }

  /**
   * Get multi-dimensional confidence score for a decision.
   * @param {string} decisionId
   */
  async fuzzyConfidence(decisionId) {
    return this.api.post('/memory/reasoning/fuzzy-confidence', {
      decision_id: decisionId
    });
  }

  // === CONFLICT REVIEW QUEUE (OUTREACH-MARIUS-HITL-SURFACE-1) ===

  /**
   * List the conflict reviews of the caller's workspace (workspace comes from auth, never a parameter).
   * @param {Object} [params]
   * @param {'open'|'resolved'} [params.status='open']
   * @param {number} [params.limit=50] 1..500
   * @param {number} [params.offset=0]
   * @returns {Promise<{items: Object[], total: number, status: string, limit: number, offset: number}>} `total` counts
   *   the reviews of that status in the workspace (a page may hold fewer rows, never more).
   */
  async listReviews({ status = 'open', limit = 50, offset = 0 } = {}) {
    const query = new URLSearchParams({ status, limit: String(limit), offset: String(offset) });
    return this.api.get(`/memory/reasoning/reviews?${query}`);
  }

  /**
   * Read one conflict review by id: the same row `listReviews` shows, open or resolved.
   * Rejects with a 404 when the id is missing, hidden from the caller or another workspace's (the service does not say
   * which).
   * @param {string} reviewId
   * @returns {Promise<Object>} a ConflictReview
   */
  async getReview(reviewId) {
    return this.api.get(`/memory/reasoning/reviews/${encodeURIComponent(reviewId)}`);
  }

  /**
   * Settle one review. The server records the authenticated caller as the actor; the body never names one
   * (a body `actor` is a 422). An identical retry returns the stored receipt; a different decision is a 409.
   * Errors: 404 unknown or another workspace's review, 403 refused, 409 conflict or stale, 422 bad body.
   * By default (`review.approval` = `person_or_key`) a signed-in person or an API key may settle: an agent or a hosted
   * connector session gets a 403 whose `message` is the service's sentence ("Only a person or an API key can approve
   * reviews in this workspace ..."), unchanged; show it as is. Under `person_only` a key gets that 403 too.
   * @param {string} reviewId
   * @param {Object} params
   * @param {'keep_a'|'keep_b'|'keep_both'} params.action
   * @param {string} params.reason non-blank, up to 2000 characters
   * @param {string} [params.expectedAnswerTag] the `answer_tag` of the row that was read. When somebody recorded another
   *   answer since, the settle is a 409 and your answer is not recorded: read the review again. Left out, nothing is
   *   compared.
   */
  async settleReview(reviewId, { action, reason, expectedAnswerTag }) {
    const body = { action, reason };
    if (expectedAnswerTag !== undefined && expectedAnswerTag !== null) body.expected_answer_tag = expectedAnswerTag;
    return this.api.post(`/memory/reasoning/reviews/${encodeURIComponent(reviewId)}/settle`, body);
  }
}
