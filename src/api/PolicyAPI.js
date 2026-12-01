/**
 * Policy API — SmartMemory-to-Stratum policy exchange (GOV-STRATUM-SEAM-1).
 *
 * Covers:
 *   GET  /memory/policy/bundle
 *   POST /memory/policy/events
 */
export class PolicyAPI {
  constructor(baseAPI) {
    this.api = baseAPI;
  }

  /**
   * Compile active workspace decisions into a Stratum policy bundle.
   *
   * @param {Object} [params]
   * @param {string | null} [params.workflow] Workflow selector echoed by the bundle.
   * @param {string | null} [params.domain] Exact source-decision domain filter.
   * @param {string[] | null} [params.statuses=['active']] Repeatable lifecycle selector.
   * @param {string | null} [params.asOf] ISO 8601 instant (SM-ASOF-DECISIONS-1), sent as `as_of`:
   *   compile from the decisions active at that instant, each rule pinned to the version
   *   live then; the bundle echoes `as_of`. Omitted means now.
   * @returns {Promise<Object>} The policy-exchange contract bundle.
   */
  async getBundle({ workflow, domain, statuses = ['active'], asOf } = {}) {
    const query = new URLSearchParams();
    if (workflow !== undefined && workflow !== null) query.append('workflow', workflow);
    if (domain !== undefined && domain !== null) query.append('domain', domain);
    if (Array.isArray(statuses)) {
      for (const status of statuses) query.append('status', status);
    }
    if (asOf !== undefined && asOf !== null) query.append('as_of', asOf);
    const qs = query.toString();
    return this.api.get(`/memory/policy/bundle${qs ? '?' + qs : ''}`);
  }

  /**
   * Record an idempotent Stratum enforcement event without reshaping contract fields.
   * @param {import('../../types/wire.js').PolicyEnforcementEvent} event Enforcement event using the contract's snake_case keys.
   * @param {{signal?: AbortSignal}} [options] `signal` cancels the request (rejects with the original `AbortError`).
   * @returns {Promise<import('../../types/wire.js').PolicyEnforcementEventResult>} `{ event_id, item_id, created, edges }`.
   */
  async recordEnforcementEvent(event, { signal } = {}) {
    return signal ? this.api.post('/memory/policy/events', event, { signal }) : this.api.post('/memory/policy/events', event);
  }
}
