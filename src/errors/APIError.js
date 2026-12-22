export class APIError extends Error {
  /**
   * @param {string} message - Error message
   * @param {number} [status=0] - HTTP status code (0 for network errors)
   * @param {Object|null} [detail=null] - Error detail from API response
   */
  constructor(message, status = 0, detail = null) {
    super(message);
    this.name = 'APIError';
    this.status = status;
    this.detail = detail;
  }
}

/**
 * HTTP 409 `decision_history_protected` (DECISION-DOOR-1 shape (b)): a generic write (a memory patch, an edge or
 * link, a graph bulk call) would change a decision's status, supersession or lifecycle links, so the service wrote
 * nothing. Decision history changes only through the decision routes (`DecisionAPI`). A subclass of `APIError`, so
 * existing `instanceof APIError` and `status === 409` checks still hold.
 */
export class DecisionHistoryProtectedError extends APIError {
  static code = 'decision_history_protected';

  constructor(message, detail = null) {
    super(message, 409, detail);
    this.name = 'DecisionHistoryProtectedError';
    this.code = DecisionHistoryProtectedError.code;
  }
}

/**
 * HTTP 409 `conflict_check_undecided` (BUG-FAIL-IF-CONFLICTED-SOURCE-DATE-1): a strict read (`failIfConflicted: true`)
 * held pairs its conflict check could not decide, for example two notes that name the same product code and give
 * different numbers the checker could not compare. Not a proven conflict, so it is not the `recall_conflict` error.
 * `pairs` (scoped id pairs) and `reason` (fixed text, no claim text) are read from the response detail. With the
 * server setting `conflict_check_unsure` at `mark` the read succeeds instead and the response carries
 * `conflict_check` (`search`) or `manifest.conflict_check` (`RecallAPI.pack`). A subclass of `APIError`, so existing
 * `instanceof APIError` and `status === 409` checks still hold.
 */
export class ConflictCheckUndecidedError extends APIError {
  static code = 'conflict_check_undecided';

  constructor(message, detail = null) {
    super(message, 409, detail);
    this.name = 'ConflictCheckUndecidedError';
    this.code = ConflictCheckUndecidedError.code;
    this.pairs = Array.isArray(detail?.detail?.pairs) ? detail.detail.pairs : [];
    this.reason = typeof detail?.detail?.reason === 'string' ? detail.detail.reason : '';
    // Core's judge build adds these to the body: passed through unchanged, null when the service did not send them.
    this.method = detail?.detail?.method ?? null;
    this.hint = detail?.detail?.hint ?? null;
    this.pairsNotChecked = detail?.detail?.pairs_not_checked ?? null;
  }
}

/**
 * HTTP 409 `decision_conflict` from `DecisionAPI.create` (DECISION-CREATE-CONFLICT-CHECK-ALL-PATHS-1): the new
 * decision contradicts rules in force and was NOT recorded. `conflicts` lists the rules (`{id, content, kind, why?,
 * dropped?}`, `kind` is `replaces` or `clash`), `choices` the answers (`replace`, `keep_both`, `cancel`) and `reason`
 * the service's plain-words message. Call `create` again with the same content and
 * `conflictChoices: {[ruleId]: 'replace'}` (or `{choice: 'keep_both', scope: '...'}`, or `'cancel'`) naming exactly the
 * rules listed. A subclass of `APIError`, so `instanceof APIError` and `status === 409` checks still hold.
 */
export class DecisionConflictError extends APIError {
  static code = 'decision_conflict';

  constructor(message, detail = null) {
    super(message, 409, detail);
    this.name = 'DecisionConflictError';
    this.code = DecisionConflictError.code;
    const wire = detail?.detail;
    this.conflicts = Array.isArray(wire?.conflicts) ? wire.conflicts : [];
    this.choices = Array.isArray(wire?.choices) ? wire.choices : [];
    this.reason = typeof wire?.message === 'string' ? wire.message : ''; // diag-door: scrubbed-service-text
  }
}

/**
 * HTTP 503 `review_setting_unavailable` (WS-NOTE-EDIT-REVIEW-1): the workspace's review setting could not be read, so
 * an edit (`MemoryAPI.update`) was refused and nothing was written. Safe to retry shortly. `error_code` and `setting`
 * (the knob core could not read, for example `review.note_edits`) are read from the body. A subclass of `APIError`, so
 * `instanceof APIError` and `status === 503` checks still hold.
 */
export class ReviewSettingUnavailableError extends APIError {
  static code = 'review_setting_unavailable';

  /**
   * @param {string} message - Error message
   * @param {Record<string, any>|null} [detail=null] - The response body
   */
  constructor(message, detail = null) {
    super(message, 503, detail);
    this.name = 'ReviewSettingUnavailableError';
    this.code = ReviewSettingUnavailableError.code;
    this.error_code = ReviewSettingUnavailableError.code;
    const wire = detail?.detail && typeof detail.detail === 'object' ? detail.detail : detail;
    /** @type {string} */
    this.setting = typeof wire?.setting === 'string' ? wire.setting : '';
  }
}
