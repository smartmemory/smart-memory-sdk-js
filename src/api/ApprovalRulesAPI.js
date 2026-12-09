/**
 * Approval rules API (DECISION-APPROVAL-RULES-1 slice 1): "changes to rules of a chosen type need one approval".
 *
 * Covers the four endpoints of `approval_rules.py`:
 *   GET  /memory/approval-rules
 *   GET  /memory/approval-rules/pending
 *   POST /memory/approval-rules/pending/{review_id}/approve
 *   POST /memory/approval-rules/pending/{review_id}/reject
 *
 * The rules themselves (`review.hold_types`, `review.approver_role`, `review.self_approval`) are changed through the
 * workspace settings (`WorkspaceAPI`), never here. Contract:
 * `smart-memory-docs/docs/features/DECISION-APPROVAL-RULES-1/approval-rules-contract.json`.
 */
export class ApprovalRulesAPI {
  constructor(baseAPI) {
    this.api = baseAPI;
  }

  /**
   * The workspace's approval rules as read now.
   * @param {Object} [params]
   * @param {string} [params.workspaceId] read this workspace's rules for this one call (a settings page for a workspace
   *   other than the one open); the client's current workspace is not changed. Omitted: the current workspace.
   * @returns {Promise<{rules_on: boolean, hold_types: 'all'|string[], approver_role: 'any'|'admin',
   *   self_approval: 'allowed'|'person_only'|'never', approval: string, plan_allows: boolean, can_change: boolean}>}
   */
  async get({ workspaceId } = {}) {
    return this.api.get('/memory/approval-rules', workspaceId ? { __workspaceId: workspaceId } : {});
  }

  /**
   * The changes the rules hold in the caller's workspace (another workspace's are never listed).
   * @param {Object} [params]
   * @param {number} [params.limit=50] 1..200
   * @param {number} [params.offset=0]
   * @returns {Promise<{items: Object[], total: number, limit: number, offset: number}>} each item: `review_id`,
   *   `old_decision_id`, `new_decision_id`, `decision_type`, `proposed_by`, `proposed_via`, `created_at`, `required_by`.
   */
  async listWaiting({ limit = 50, offset = 0 } = {}) {
    const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    return this.api.get(`/memory/approval-rules/pending?${query}`);
  }

  /**
   * Approve one waiting change: the new version applies. Errors: 403 with `detail.code`
   * `approval_proposer_cannot_approve` or `approval_admin_required` (show `detail.message` as is), 404
   * `approval_not_found` (unknown id, another workspace's review, or a change the rules do not hold).
   * @param {string} reviewId
   * @param {{reason: string}} params non-blank, up to 500 characters
   */
  async approve(reviewId, { reason }) {
    return this.api.post(`/memory/approval-rules/pending/${encodeURIComponent(reviewId)}/approve`, { reason });
  }

  /**
   * Reject one waiting change: the rule in force stays as it is.
   * @param {string} reviewId
   * @param {{reason: string}} params
   */
  async reject(reviewId, { reason }) {
    return this.api.post(`/memory/approval-rules/pending/${encodeURIComponent(reviewId)}/reject`, { reason });
  }
}
