/**
 * Summary API — Memory snapshot lifecycle (CORE-SUMMARY-1, E2).
 *
 * Covers the seven endpoints from `summary.py`:
 *   POST   /memory/summary/generate
 *   GET    /memory/summary/latest
 *   GET    /memory/summary/list
 *   GET    /memory/summary/delta
 *   GET    /memory/summary/{snapshot_id}
 *   GET    /memory/summary/{snapshot_id}/markdown
 *   DELETE /memory/summary/{snapshot_id}
 *
 * See `docs/features/CORE-SUMMARY-1/snapshot-contract.json` for the
 * canonical request / response shapes.
 */
function querySuffix(params) {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => value != null)
  ).toString();
  return query ? `?${query}` : '';
}

export class SummaryAPI {
  constructor(baseAPI) {
    this.api = baseAPI;
  }

  /**
   * Fire a manual snapshot for the current workspace.
   * Throws on 409 lock_held — concurrent /generate from the same workspace.
   * @param {Object} [params]
   * @param {string} [params.windowStart] ISO 8601 datetime string
   * @param {boolean} [params.includeMarkdown=true]
   */
  async generate({ windowStart = null, includeMarkdown = true } = {}) {
    return this.api.post('/memory/summary/generate', {
      window_start: windowStart,
      include_markdown: includeMarkdown,
    });
  }

  /** Most recent snapshot for the current workspace, or null on 404. */
  async latest() {
    try {
      return await this.api.get('/memory/summary/latest');
    } catch (e) {
      if (e?.status === 404) return null;
      throw e; // diag-door: sdk-made-or-caller-reason
    }
  }

  /** Specific snapshot by id, or null on 404. */
  async get(snapshotId) {
    try {
      return await this.api.get(`/memory/summary/${snapshotId}`);
    } catch (e) {
      if (e?.status === 404) return null;
      throw e; // diag-door: sdk-made-or-caller-reason
    }
  }

  /** Fast-path graph-only markdown for a snapshot. */
  async getMarkdown(snapshotId) {
    try {
      return await this.api.get(`/memory/summary/${snapshotId}/markdown`);
    } catch (e) {
      if (e?.status === 404) return null;
      throw e; // diag-door: sdk-made-or-caller-reason
    }
  }

  /**
   * List snapshots for the current workspace, newest first.
   * @param {Object} [params]
   * @param {boolean|null} [params.isHeartbeat]
   * @param {number} [params.limit=20]
   * @param {string} [params.before] ISO 8601 datetime
   */
  async list({ isHeartbeat = null, limit = 20, before = null } = {}) {
    const suffix = querySuffix({ limit, is_heartbeat: isHeartbeat, before });
    return this.api.get(`/memory/summary/list${suffix}`);
  }

  /** SnapshotDelta between two snapshots. Returns null on 404. */
  async delta({ from: fromId, to: toId }) {
    try {
      const suffix = querySuffix({ from: fromId, to: toId });
      return await this.api.get(`/memory/summary/delta${suffix}`);
    } catch (e) {
      if (e?.status === 404) return null;
      throw e; // diag-door: sdk-made-or-caller-reason
    }
  }

  /** Admin-only delete. Throws on 403/404/500. */
  async delete(snapshotId) {
    return this.api.delete(`/memory/summary/${snapshotId}`);
  }
}
