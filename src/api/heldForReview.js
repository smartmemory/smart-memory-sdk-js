/**
 * True when a `MemoryAPI.update` answer says the edit was NOT applied and waits for a person to approve it
 * (WS-NOTE-EDIT-REVIEW-1: the service answers 202 `{status: 'held_for_review', review_id, item_id}`). Never treat such
 * an answer as "updated": the note is unchanged until the review is approved.
 *
 * @param {unknown} result - the value `update` resolved to
 * @returns {result is import('../../types/wire.js').HeldForReviewResult}
 */
export function isHeldForReview(result) {
  return Boolean(result) && typeof result === 'object' && /** @type {any} */ (result).status === 'held_for_review';
}
