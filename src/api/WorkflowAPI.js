/**
 * Workflow API: workflows, placements and moves (SM-WORKFLOW-CLIENTS-1).
 *
 * Routes from SM-WORKFLOW-SERVICE-1 (`memory_service/api/routes/workflows.py`), contract
 * `contracts/workflows.json` 1.0.0 (versioned copy:
 * `smart-memory-docs/docs/features/SM-WORKFLOW-KIND-1/workflows-contract.json`). Method names mirror the
 * contract endpoint names in camelCase; bodies and answers keep the contract's snake_case fields.
 *
 * Privacy: another member's private workflow, placement or move list answers 404 `workflow_not_found` /
 * `placement_not_found`, exactly like an id that does not exist. An admin opens one on purpose with
 * `{ adminOpen: '<reason>' }` (the `X-Workflow-Admin-Open` header, logged by the service).
 * History: a move is appended once and never edited; the same `idempotency_key` again answers the stored move
 * with `replayed: true` and adds nothing.
 *
 * Errors throw `APIError`; `client.workflows.errorCode(error)` reads the contract code.
 */
import { pathId } from './pathId.js';

export const ADMIN_OPEN_HEADER = 'X-Workflow-Admin-Open';

/**
 * The contract error code of a failed workflow call (`{error, message}`), else null.
 * @param {any} error
 * @returns {string|null}
 */
export function workflowErrorCode(error) {
  const detail = error?.detail;
  if (typeof detail?.error === 'string') return detail.error;
  if (typeof detail?.detail?.code === 'string') return detail.detail.code;
  return null;
}

const wf = (id) => `/memory/workflows/${pathId(id, '/memory/workflows/')}`;
const pl = (id) => `/memory/placements/${pathId(id, '/memory/placements/')}`;

function query(params) {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (key === 'offset' && Number(value) === 0) continue;
    qs.set(key, String(value));
  }
  const text = qs.toString();
  return text ? `?${text}` : '';
}

function adminHeaders(adminOpen) {
  if (adminOpen === undefined || adminOpen === null) return {};
  return { headers: { [ADMIN_OPEN_HEADER]: adminOpen || 'admin open' } };
}

function itemRef(ref) {
  if (!ref || !ref.kind || !ref.id) throw new Error('itemRef needs a non-empty kind and id');
  return { kind: String(ref.kind), id: String(ref.id) };
}

function pick(source, keys) {
  const out = {};
  for (const [from, to] of keys) if (source[from] !== undefined) out[to] = source[from];
  return out;
}

export class WorkflowAPI {
  constructor(baseAPI) {
    this.api = baseAPI;
  }

  /**
   * The contract error code of a failed workflow call (`workflow_not_found`, `version_conflict` ...), else null.
   * @param {any} error
   * @returns {string|null}
   */
  errorCode(error) {
    return workflowErrorCode(error);
  }

  // Workflows ----------------------------------------------------------------------------------------------------

  /** Workflows the caller may see; `owner` may name only the caller. @returns {Promise<{workflows: object[], total: number}>} */
  async list({ status, owner, limit, offset, adminOpen } = {}) {
    return this.api.get(`/memory/workflows${query({ status, owner, limit, offset })}`, adminHeaders(adminOpen));
  }

  /** Create a workflow (no id, version or timestamps). */
  async create(spec) {
    return this.api.post('/memory/workflows', spec);
  }

  async get(workflowId, { adminOpen } = {}) {
    return this.api.get(wf(workflowId), adminHeaders(adminOpen));
  }

  /** Rename only (no version bump). */
  async update(workflowId, { name }) {
    return this.api.patch(wf(workflowId), { name });
  }

  async listVersions(workflowId, { limit, offset } = {}) {
    return this.api.get(`${wf(workflowId)}/versions${query({ limit, offset })}`);
  }

  /** File an inert proposal; nothing changes until the owner accepts it. */
  async proposeChange(workflowId, after, { baseVersion, proposedBy } = {}) {
    const body = { after, base_version: baseVersion };
    if (proposedBy !== undefined) body.proposed_by = proposedBy;
    return this.api.post(`${wf(workflowId)}/versions`, body);
  }

  /** Owner only; `expectedVersion` answers 409 `version_conflict` when the head moved. */
  async accept(workflowId, { expectedVersion, stageDispositions } = {}) {
    const body = pick({ expectedVersion, stageDispositions }, [
      ['expectedVersion', 'expected_version'],
      ['stageDispositions', 'stage_dispositions'],
    ]);
    return this.api.post(`${wf(workflowId)}/accept`, body);
  }

  async dismiss(workflowId) {
    return this.api.post(`${wf(workflowId)}/dismiss`, {});
  }

  async archive(workflowId) {
    return this.api.post(`${wf(workflowId)}/archive`, {});
  }

  // Placements and moves -----------------------------------------------------------------------------------------

  /** Place an item (first stage by default). @returns {Promise<{placement: object, move: object|null}>} */
  async createPlacement(workflowId, ref, { stage, runId, cameFrom } = {}) {
    const body = {
      item_ref: itemRef(ref),
      ...pick({ stage, runId, cameFrom }, [['stage', 'stage'], ['runId', 'run_id'], ['cameFrom', 'came_from']]),
    };
    return this.api.post(`${wf(workflowId)}/placements`, body);
  }

  /** The board. @returns {Promise<{placements: object[], total: number}>} */
  async listPlacements(workflowId, { stage, limit, offset, adminOpen } = {}) {
    return this.api.get(`${wf(workflowId)}/placements${query({ stage, limit, offset })}`, adminHeaders(adminOpen));
  }

  async getPlacement(placementId, { adminOpen } = {}) {
    return this.api.get(pl(placementId), adminHeaders(adminOpen));
  }

  /** Take an item off a board: appends a final move, deletes no history. */
  async deletePlacement(placementId, { reason, idempotencyKey } = {}) {
    const options = idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {};
    return this.api.delete(`${pl(placementId)}${query({ reason })}`, options);
  }

  /** Append one move. @returns {Promise<{move: object, replayed: boolean}>} */
  async appendMove(placementId, { to, by, via, idempotencyKey, reason, fieldWrite }) {
    if (!idempotencyKey) throw new Error('idempotencyKey is required: a move is appended once');
    const body = { to, by, via, idempotency_key: idempotencyKey };
    if (reason !== undefined) body.reason = reason;
    if (fieldWrite !== undefined) body.field_write = fieldWrite;
    return this.api.post(`${pl(placementId)}/moves`, body);
  }

  /** Every move of a placement, newest first. @returns {Promise<{moves: object[], total: number}>} */
  async listMoves(placementId, { limit, offset, adminOpen } = {}) {
    return this.api.get(`${pl(placementId)}/moves${query({ limit, offset })}`, adminHeaders(adminOpen));
  }

  /** Every placement the caller may see for one item; with `includeMoves` each carries its moves newest first. */
  async itemPlacements(ref, { includeMoves = false, limit, offset } = {}) {
    const { kind, id } = itemRef(ref);
    const includeFlag = includeMoves ? 'true' : undefined;
    return this.api.get(`/memory/items/placements${query({ kind, id, include_moves: includeFlag, limit, offset })}`);
  }

  /**
   * Note B6: every move of an item across the workflows the caller may see, newest first. Each move carries
   * `workflow_id` and `workflow_name` (stamped from its placement when the move lacks them), `by` and `at`. Reads
   * every placement page, and the full move list of a placement whose embedded moves were truncated.
   * @returns {Promise<object[]>}
   */
  async history(ref) {
    const moves = [];
    let offset = 0;
    for (;;) {
      const page = await this.itemPlacements(ref, { includeMoves: true, limit: 100, offset });
      const rows = page?.placements || [];
      for (const placement of rows) moves.push(...(await this._allMoves(placement)));
      offset += rows.length;
      if (!rows.length || typeof page?.total !== 'number' || offset >= page.total) break;
    }
    const key = (m) => `${m.at || ''}\u0000${m.id || ''}`;
    return moves.sort((a, b) => (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0));
  }

  /** @private */
  async _allMoves(placement) {
    let rows = placement.moves || [];
    if (placement.moves_truncated) {
      rows = [];
      for (let offset = 0; ;) {
        const page = await this.listMoves(placement.id, { limit: 200, offset });
        const chunk = page?.moves || [];
        rows.push(...chunk);
        offset += chunk.length;
        if (!chunk.length || offset >= (page?.total || 0)) break;
      }
    }
    const stamp = {};
    if (placement.workflow_id != null) stamp.workflow_id = placement.workflow_id;
    if (placement.workflow_name != null) stamp.workflow_name = placement.workflow_name;
    return rows.map((move) => ({ ...stamp, ...move }));
  }
}
