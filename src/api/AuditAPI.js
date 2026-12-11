/**
 * Audit API: list and export a workspace's audit events (AUDIT-LOG-SDK-1).
 *
 * Routes from AUDIT-LOG-READ-1 (`memory_service/api/routes/audit_log.py`), contract `audit-event-contract.json`
 * `routes`: `GET /memory/audit/events` (a page; Team and Enterprise) and `GET /memory/audit/events/export`
 * (a streamed file; Enterprise). Workspace and tenant admins only.
 *
 * The workspace is the one the caller names: it rides on that one call as `X-Workspace-Id` and the client's current
 * workspace is not changed or added to. Errors throw `APIError`, never an empty answer: 402
 * `audit_log_plan_required` / `audit_export_enterprise_only` (the detail carries `upgrade_url`), 403
 * `audit_log_admin_only`, 404 `workspace_not_found`, 422 `audit_query_invalid`. `client.audit.errorCode(error)`
 * reads the contract code.
 */

import { readStreamChunk } from './abort.js';

export const EXPORT_FORMATS = ['csv', 'jsonl'];

/**
 * The contract error code of a failed audit call, else null.
 * @param {any} error
 * @returns {string|null}
 */
export function auditErrorCode(error) {
  const detail = error?.detail;
  if (typeof detail?.detail?.error === 'string') return detail.detail.error;
  if (typeof detail?.error === 'string') return detail.error;
  return null;
}

const moment = (value) => (value instanceof Date ? value.toISOString() : value);

function query(params) {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) value.forEach((v) => qs.append(key, String(v)));
    else qs.append(key, String(value));
  }
  const text = qs.toString();
  return text ? `?${text}` : '';
}

function requireWorkspace(workspaceId) {
  if (!workspaceId || typeof workspaceId !== 'string') {
    throw new TypeError('workspaceId is required: the audit log is read one workspace at a time');
  }
  return workspaceId;
}

/** Lines of a streamed body, one string each, without the newline; the stream is released when the caller stops. */
async function* readLines(response, signal) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  try {
    for (;;) {
      const { done, value } = await readStreamChunk(reader, signal);
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const parts = pending.split('\n');
      pending = parts.pop();
      for (const line of parts) yield line.endsWith('\r') ? line.slice(0, -1) : line;
    }
    pending += decoder.decode();
    if (pending) yield pending;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export class AuditAPI {
  constructor(baseAPI) {
    this.api = baseAPI;
  }

  /** @param {any} error @returns {string|null} */
  errorCode(error) {
    return auditErrorCode(error);
  }

  /**
   * One page of the workspace's audit log, newest first.
   * `kinds` are exact kinds or a family prefix ending in `.`; `actor` is `<kind>:<id>` as returned; `result` is
   * `ok`, `refused`, `error` or `unknown`. Pass `next_cursor` back as `cursor`; `null` ends the list.
   * @param {string} workspaceId
   * @param {{since?: string|Date, until?: string|Date, kinds?: string[], actor?: string, result?: string,
   *   targetId?: string, cursor?: string, limit?: number, signal?: AbortSignal}} [options]
   * @returns {Promise<{events: object[], next_cursor: string|null, workspace_id: string, retention_days: number,
   *   recording_since: string|null}>}
   */
  async listEvents(workspaceId, { since, until, kinds, actor, result, targetId, cursor, limit, signal } = {}) {
    const qs = query({
      since: moment(since), until: moment(until), kind: kinds, actor, result, target_id: targetId, cursor, limit,
    });
    return this.api.get(`/memory/audit/events${qs}`, { __workspaceId: requireWorkspace(workspaceId), signal });
  }

  /**
   * Ask the service "was anything rewritten?" (PLAT-AUDIT-VERIFY-MCP-1, Enterprise). `GET /memory/audit/verify`; the
   * body comes back verbatim. With `itemId`: item mode (`chain_verified` true, false or null for an all-legacy
   * chain). Without: workspace mode, one page of the latest checkpoint manifest with one `state`. A page with
   * `items_checked < items_total` is PARTIAL, not a whole-workspace verdict: page with `itemOffset`.
   * The state is the service's, never recomputed here. A refusal throws `APIError`, never a result: 402 (not
   * Enterprise; per-item status is free through `explain()`) and 503 (`chain_verification_unavailable`, no verdict
   * was computed). `workspaceId` names the workspace of this call; left out, the client's own is used; an empty or blank one throws
   * `TypeError` before any request.
   * @param {{itemId?: string|null, itemLimit?: number, itemOffset?: number, workspaceId?: string,
   *   signal?: AbortSignal}} [options]
   * @returns {Promise<object>}
   */
  async verify({ itemId = null, itemLimit = 100, itemOffset = 0, workspaceId, signal } = {}) {
    const qs = query({ item_id: itemId, item_limit: itemLimit, item_offset: itemOffset });
    if (workspaceId != null) requireWorkspace(typeof workspaceId === 'string' ? workspaceId.trim() : workspaceId);
    return this.api.get(`/memory/audit/verify${qs}`, { ...(workspaceId != null ? { __workspaceId: workspaceId } : {}), signal });
  }

  /**
   * Export the window (at most 366 days) as `jsonl` or `csv`, oldest first. A refusal throws here, before any line
   * is returned; `lines` is an async iterable of lines (the CSV header first), released when the loop stops.
   * @param {string} workspaceId
   * @param {{since: string|Date, until: string|Date, format?: 'csv'|'jsonl', kinds?: string[], actor?: string[],
   *   result?: string[], signal?: AbortSignal}} options
   * @returns {Promise<{filename: string|null, contentType: string|null, lines: AsyncIterable<string>}>}
   */
  async exportEvents(workspaceId, { since, until, format = 'jsonl', kinds, actor, result, signal } = {}) {
    if (!EXPORT_FORMATS.includes(format)) throw new TypeError('format is csv or jsonl');
    const qs = query({ since: moment(since), until: moment(until), format, kind: kinds, actor, result });
    const response = await this.api.get(`/memory/audit/events/export${qs}`, {
      __workspaceId: requireWorkspace(workspaceId), __rawResponse: true, signal,
    });
    const named = /filename="([^"]+)"/.exec(response.headers?.get?.('content-disposition') || '');
    return {
      filename: named ? named[1] : null,
      contentType: response.headers?.get?.('content-type') || null,
      lines: readLines(response, signal),
    };
  }
}
