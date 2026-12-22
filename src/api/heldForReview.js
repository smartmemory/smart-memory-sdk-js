/**
 * True when a `MemoryAPI.update` answer says the edit was NOT applied and waits for a person to approve it
 * (WS-NOTE-EDIT-REVIEW-1: the service answers 202 `{status: 'held_for_review', review_id, item_id}`). Never treat such
 * an answer as "updated": the note is unchanged until the review is approved.
 *
 * False for any other held answer (a held decision change carries `old_decision_id` and `new_decision_id`, not
 * `item_id`), so `item_id` and `review_id` are strings whenever this is true.
 *
 * @param {unknown} result - the value `update` resolved to
 * @returns {result is import('../../types/wire.js').HeldForReviewResult}
 */
export function isHeldForReview(result) {
  if (!result || typeof result !== 'object') return false;
  const { status, item_id: itemId, review_id: reviewId } = /** @type {Record<string, unknown>} */ (result);
  return status === 'held_for_review' && typeof itemId === 'string' && typeof reviewId === 'string';
}
