/**
 * CORE-RERANK-EXPOSE-1 search evidence, passed through without transformation.
 * A null rerank_score means unverified, never zero or implicitly relevant.
 * Scores are raw logits only for a model whose actual activation is Identity.
 * Unknown model revision/activation never establishes cross-model comparability.
 * @typedef {'scored'|'unscored_tail'|'bypass_disabled'|'bypass_pending'|'bypass_memory_type'|'bypass_recency'|'bypass_empty_query'|'bypass_small_pool'|'model_unavailable'|'prediction_failed'|'invalid_score'|'post_rerank_insertion'|'not_reranked'} RerankStatus
 * @typedef {Object} RerankEvidence
 * @property {number|null} rerank_score
 * @property {RerankStatus} rerank_status
 * @property {{name: string, revision: string|null, activation: string|null}|null} rerank_model
 * @property {number|null} rerank_pool_size Pool before final truncation.
 * @property {number|null} rerank_candidate_count Pairs submitted to prediction.
 * @property {number|null} rerank_scored_count Finite scores obtained in the pool.
 * @property {boolean|null} rerank_pool_capped A scored head left an unscored tail.
 * @property {number|null} rerank_max_doc_chars Effective prefix limit, not dead config.
 */

import { decodeReceipt, legacyNoStatus } from './receipt.js'; // legacyNoStatus: TODO(SVC-INGEST-WAIT-STATUS-1)
import { awaitReceipt } from './awaitReceipt.js';
import { isCallerReason, throwIfAborted } from './abort.js';
import { APIError } from '../errors/APIError.js';
import { UnsupportedReceiptError } from '../errors/ReceiptErrors.js';
import { readEvents } from './sse.js';
import { resolveIdempotencyKeyForSave, submitWithRetry, mapAdmissionError, snapshotRequest, submissionOptions } from './submit.js';
import * as diag from '../diagnostics.js';

let warnedLegacyDocumentIngest = false;

const CHECKPOINT_ID = /^ckpt_[0-9a-f]{12}$/;

/** An empty thread or plan id is refused before the request: the server would read it as other work. */
function refuseEmptySelectors(selectors) {
  for (const [field, value] of Object.entries(selectors)) {
    if (value !== '') continue;
    const message = `${field} must not be empty`;
    throw new APIError(message, 400, { detail: { code: 'checkpoint_invalid', message, field } });
  }
}

function isHttpUrl(source) {
  if (typeof source !== 'string' || !/^https?:\/\//i.test(source)) return false;
  try {
    const url = new URL(source);
    return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
  } catch {
    return false;
  }
}

// Misspellings of the `metadataFilter` option (camelCase and the wire name). Same set the service
// refuses with a 422 on POST /memory/search, plus `metadata_filter` itself, which this SDK does not accept.
const SEARCH_FILTER_NEAR_MISS_OPTIONS = new Set([
  'filters', 'filter', 'metadata_filter', 'metadata_filters', 'metadataFilters', 'where', 'meta_filter',
  'business_scope', 'valid_at', 'businessScopes', 'scope_go_lives', 'scopeGoLives',
]);


/** `wait` is `'stored'` or `'extracted'` (docs FULL-ALIGN-1 G11); sent only when set. G98: never `'extracted'` without analysis. */
function applyWait(body, wait, usePipeline) {
  if (wait === null || wait === undefined) return;
  if (wait !== 'stored' && wait !== 'extracted') throw new TypeError(`wait must be 'stored' or 'extracted', got ${JSON.stringify(wait)}`);
  if (wait === 'extracted' && usePipeline === false) {
    throw new TypeError("wait: 'extracted' needs usePipeline: true: a save that skips analysis is never extracted");
  }
  body.wait = wait;
}

/** Convert opt-in replacement qualifiers without changing nested contract field names. */
export function validityWriteOptions({ scopeGoLives, validFrom }) {
  const body = {};
  if (scopeGoLives != null) body.scope_go_lives = scopeGoLives.map(entry => ({
    ...entry,
    valid_from: entry.valid_from instanceof Date ? entry.valid_from.toISOString() : entry.valid_from,
  }));
  if (validFrom != null) body.valid_from = validFrom instanceof Date ? validFrom.toISOString() : validFrom;
  return body;
}

export class MemoryAPI {
  constructor(baseAPI) {
    this.api = baseAPI;
  }

  /**
   * One logical save: mint (or reuse) the `idempotency_key`, send the identical body up to four
   * times on transport loss or 408/429/500/502/503/504 (ST14), and decode the 2.0 receipt.
   * The whole request is snapshotted before the first send, so every attempt carries the same bytes
   * even if the caller changes a nested object while one is in flight.
   * `legacyBridge` (add and ingest only, never an edit) also reads the pre-receipt body
   * (TODO(SVC-INGEST-WAIT-STATUS-1): remove with the bridge).
   * @private
   */
  async _save(path, body, { idempotencyKey, method = 'post', expectedRevision, legacyBridge = false, signal } = {}) {
    throwIfAborted(signal); // before a key is minted, so a cancelled save needs no secure random source
    const key = await resolveIdempotencyKeyForSave(idempotencyKey);
    const request = snapshotRequest({ ...body, idempotency_key: key });
    const guard = submissionOptions(this.api);
    const options = signal ? { ...(guard || {}), signal } : guard;
    const send = () => this.api[method](path, request, ...(options ? [options] : []));
    let raw;
    try {
      raw = await submitWithRetry(send, { idempotencyKey: key, signal });
    } catch (error) {
      if (isCallerReason(error, signal)) throw error; // diag-door: sdk-made-or-caller-reason
      throw mapAdmissionError(error, { expectedRevision });
    }
    return decodeReceipt(raw, { legacyBridge });
  }

  /**
   * Read the scoped status of a save, edit or stage run (`GET /memory/status/{run_id}`).
   * @param {string|{status_url: string}} target A `run_id` or a receipt.
   * @param {{waitMs?: number, signal?: AbortSignal}} [options] `waitMs` holds the read (at most 10000).
   * @returns {Promise<import('./receipt.js').SaveReceipt>}
   */
  async getStatus(target, { waitMs = 0, signal } = {}) {
    if (target?.legacy) throw legacyNoStatus(); // TODO(SVC-INGEST-WAIT-STATUS-1): remove with the bridge
    let path = typeof target === 'string' ? `/memory/status/${encodeURIComponent(target)}` : target?.status_url;
    if (typeof path !== 'string' || !path) throw new TypeError('getStatus needs a run_id or a receipt with a status_url');
    if (waitMs > 0) path += `${path.includes('?') ? '&' : '?'}wait_ms=${Math.min(10000, Math.floor(waitMs))}`;
    return decodeReceipt(await this.api.get(path, signal ? { signal } : {}));
  }

  /**
   * Wait for a receipt to reach terminal fate (G53). Resolves at once for a terminal receipt; on the
   * deadline (30 s default) it RESOLVES with the pending receipt flagged `client_timed_out: true`.
   * @param {import('./receipt.js').SaveReceipt} receipt
   * @param {{timeoutMs?: number, holdMs?: number, signal?: AbortSignal}} [options]
   */
  async awaitReceipt(receipt, options = {}) {
    return awaitReceipt(this.api, receipt, options);
  }

  /**
   * Create a memory item.
   *
   * Hosted add, ingest, document and conversation saves replay the original receipt for the
   * same key and body in the same tenant, workspace, user and route. Changed bodies return
   * 409 idempotency_conflict. Bindings last 30 days, then retry_key_expired requires explicit
   * new-save consent with a new key. Current authority and subject visibility gate replays.
   *
   * Resolves to a 2.0 save receipt (`SaveReceipt`), not the stored item: `receipt.item_id`,
   * `receipt.run_id`, `receipt.revision`, `String(receipt)` is `'mem_123 (stored)'`. Use
   * {@link MemoryAPI#awaitReceipt} to wait for a terminal state. Transport loss is retried up
   * to four attempts with one `idempotency_key`; pass `idempotencyKey` to reuse a persisted key.
   *
   * Provenance like `retrieved_context_ids` travels inside `metadata` — the storage
   * layer lifts it onto the server-side MemoryItem; no dedicated option exists
   * (GRAPH-API-1i wire field added then removed 2026-08-02).
   *
   * @param {Object} options
   * @param {string} options.content - Memory content
   * @param {string} [options.memoryType='semantic'] - Memory type
   * @param {Object} [options.metadata] - Additional metadata
   * @param {boolean} [options.usePipeline=true] - Run the full extraction pipeline
   * @param {string} [options.profileName] - Pipeline profile, routed server-side
   * @param {Object} [options.conversationContext] - Conversation-aware extraction context
   * @param {boolean} [options.embed] - SVC-EMBED-CONTROL-1 embedding override.
   *   `true` forces an embedding, `false` suppresses one, omitted leaves existing
   *   behaviour untouched. **Only valid with `usePipeline: false`** — the server
   *   answers 400 for the combination rather than silently ignoring it, because
   *   the ingestion pipeline has no per-item override.
   * @param {'stored'|'extracted'} [options.wait] - INGEST-BG-SDK-1. Omitted: the service default (a hosted service
   *   returns once the note is stored, `processing_stage: 'stored'`, and reads it with the model in the background;
   *   `memories.awaitReceipt(receipt)` waits for the rest). `'stored'` asks for that quick return. `'extracted'`
   *   holds the call until the model reader is done. `'extracted'` with `usePipeline: false` is refused here
   *   (the service refuses it too: a save that skips analysis is never extracted).
   * @param {string} [options.idempotencyKey] - Reuse a persisted key for an explicit later retry.
   * @param {AbortSignal} [options.signal] - Cancels the save, including a pending retry wait; rejects with the signal's own reason (never retried).
   * @param {{signal?: AbortSignal}} [requestOptions] - Trailing form of `options.signal`; the inline one wins when both are set.
   * @returns {Promise<import('./receipt.js').SaveReceipt>}
   */
  async create({
    content,
    memoryType = 'semantic',
    metadata = null,
    usePipeline = true,
    profileName = null,
    conversationContext = null,
    embed = null,
    extractDecisions = null,
    wait = null,
    idempotencyKey,
    signal: inlineSignal,
  }, { signal: trailingSignal } = {}) {
    const signal = inlineSignal ?? trailingSignal;
    const body = {
      content,
      memory_type: memoryType,
      metadata,
      use_pipeline: usePipeline,
      profile_name: profileName,
    };
    if (conversationContext !== null && conversationContext !== undefined) {
      body.conversation_context = conversationContext;
    }
    // Send only when set, so an omitted option is byte-identical to the
    // pre-SVC-EMBED-CONTROL-1 request.
    if (embed !== null && embed !== undefined) {
      body.embed = embed;
    }
    // BUG-EXPORT-CLEAR-IMPORT-DUPLICATE-DECISIONS-1: `false` adds the note with decision extraction off. Sent only
    // when set (null keeps the service default).
    if (extractDecisions !== null && extractDecisions !== undefined) {
      body.extract_decisions = extractDecisions;
    }
    applyWait(body, wait, usePipeline);
    return this._save('/memory/add', body, { idempotencyKey, legacyBridge: true, signal }); // TODO(SVC-INGEST-WAIT-STATUS-1)
  }

  async get(id) {
    const response = await this.api.get(`/memory/${encodeURIComponent(id)}`);
    return { ...response, id: response.item_id || response.id };
  }

  /**
   * Update a memory item without `expectedRevision`: resolves to the service body as is. When the workspace holds note
   * edits for review (`review.note_edits=review`) and the edit changes the content or memory type, that body is
   * `{status: 'held_for_review', review_id, item_id}` and the note is unchanged: test it with {@link isHeldForReview}.
   * A 503 `review_setting_unavailable` rejects with `ReviewSettingUnavailableError`.
   *
   * Stays first: without strictNullChecks, `null` and `undefined` also match the receipt signature below.
   * An `expectedRevision` typed `any` (`receipt.revision` is) also matches here: check that it is a string or number
   * before passing it.
   *
   * @overload
   * @param {string} id - Memory item ID
   * @param {import('../../types/wire.js').MemoryUpdateFields} updates - Update fields
   * @param {{expectedRevision?: null|undefined, idempotencyKey?: string|undefined}} [options]
   * @returns {Promise<Record<string, any> | import('../../types/wire.js').HeldForReviewResult>}
   */
  /**
   * Update a memory item, admitted edit: `expectedRevision` is sent as `expected_revision` (G131 edit precondition).
   * Resolves to a save receipt, is retried like a save under one `idempotency_key`, and a stale revision rejects with
   * `AdmissionConflictError` (`code: 'revision_conflict'`, `currentRevision`), never retried. It is never held for
   * review: a service without the precondition (the hosted service today) refuses the request with a 422
   * `expected_revision_unsupported` before looking at it.
   *
   * @overload
   * @param {string} id - Memory item ID
   * @param {import('../../types/wire.js').MemoryUpdateFields} updates - Update fields
   * @param {{expectedRevision: string|number, idempotencyKey?: string|undefined}} options
   * @returns {Promise<import('./receipt.js').SaveReceipt>}
   */
  /**
   * Update a memory item when it is only known at run time whether there is an `expectedRevision`: resolves to either
   * result above (`instanceof SaveReceipt` tells them apart).
   *
   * @overload
   * @param {string} id - Memory item ID
   * @param {import('../../types/wire.js').MemoryUpdateFields} updates - Update fields
   * @param {{expectedRevision?: string|number|null|undefined, idempotencyKey?: string|undefined}} [options]
   * @returns {Promise<import('./receipt.js').SaveReceipt | Record<string, any> | import('../../types/wire.js').HeldForReviewResult>}
   */
  /**
   * Implementation of the overloads above (CORE-CRUD-UPDATE-1 contract). The widest one stays last: it is the one
   * `Parameters` and `ReturnType` see.
   *
   * @param {string} id - Memory item ID
   * @param {Object} updates - Update fields
   * @param {string} [updates.content] - Convenience — replaces content
   * @param {Object} [updates.metadata] - Convenience — deep-merges with existing metadata
   * @param {Object} [updates.properties] - Advanced — direct node-property dict.
   *   When provided, takes precedence over content/metadata conveniences.
   *   In `metadata` and `properties` an empty value (`null`, `''`, `{}`) removes the field. `[]` is a value. A
   *   field left out (or `undefined`) stays. A field that may not be emptied rejects with status 422, error code
   *   `field_not_clearable` and the field's name, and nothing is changed.
   * @param {'merge'|'replace'} [updates.write_mode] - Node-property write semantics.
   *   'merge' (default) overlays new properties; 'replace' replaces all
   *   (preserving memory_type and node_category).
   * @param {Object} [options]
   * @param {string|number|null} [options.expectedRevision] - G131 edit precondition, sent as
   *   `expected_revision`. With it the call is an admitted edit: it resolves to a save receipt, is
   *   retried like a save under one `idempotency_key`, and a stale revision rejects with
   *   `AdmissionConflictError` (`code: 'revision_conflict'`, `currentRevision`), never retried.
   *   Without it the request is the legacy PATCH and resolves to the raw response.
   * @param {string} [options.idempotencyKey] - Reuse a persisted key (only used with `expectedRevision`).
   * @returns {Promise<any>} A save receipt with `expectedRevision`, else the service body as is. When the
   *   workspace holds note edits for review (`review.note_edits=review`) and the edit changes the content or memory
   *   type, that body is `{status: 'held_for_review', review_id, item_id}` and the note is unchanged: test it with
   *   {@link isHeldForReview}. A 503 `review_setting_unavailable` rejects with `ReviewSettingUnavailableError`.
   */
  async update(id, updates, { expectedRevision, idempotencyKey } = {}) {
    const path = `/memory/${encodeURIComponent(id)}`;
    if (expectedRevision === undefined || expectedRevision === null) {
      return this.api.patch(path, updates);
    }
    const body = { ...updates, expected_revision: expectedRevision };
    return this._save(path, body, { idempotencyKey, expectedRevision, method: 'patch' });
  }

  /**
   * Create a replacement. A scopeGoLives rollout preserves the predecessor outside activated sites.
   * @param {string} id
   * @param {{content: string, memoryType?: string, metadata?: Object, reason?: string,
   *   scopeGoLives?: Array<{scope: {site: string}|null, valid_from: string|Date}>, validFrom?: string|Date}} options
   */
  async supersede(id, { content, memoryType, metadata = {}, reason, scopeGoLives, validFrom }) {
    return this.api.post(`/memory/${encodeURIComponent(id)}/supersede`, {
      content,
      memory_type: memoryType,
      metadata,
      reason,
      ...validityWriteOptions({ scopeGoLives, validFrom })
    });
  }

  /**
   * Link two ALREADY-STORED items as a supersession (SVC-SUPERSEDE-LINK-1).
   *
   * Use this when both records exist. Use {@link supersede} instead when the
   * replacement still has to be created from content.
   *
   * The write stamps the OLD record with `superseded`, `superseded_by` and
   * `superseded_at`. Detect supersession by reading those off a recalled record —
   * the newer record carries no marker, so never scan for inbound links.
   *
   * @param {string} id - The OLD item (the one being superseded)
   * @param {string} newItemId - The NEW item; must already exist and be in scope
   * @param {string|null} [reason] - Optional human-readable reason
   * @param {{scopeGoLives?: Array<{scope: {site: string}|null, valid_from: string|Date}>,
   *   validFrom?: string|Date}} [options] Scoped schedule or legacy global effective date.
   *   Scoped writes return a scheduled receipt and do not globally close the predecessor.
   * @throws 400 if `newItemId` equals `id`; 404 if either item is missing *or*
   *   out of scope (deliberately indistinguishable); 409 if the store declined.
   */
  async supersedeLink(id, newItemId, reason = null, { scopeGoLives, validFrom } = {}) {
    return this.api.post(`/memory/${encodeURIComponent(id)}/supersede-link`, {
      new_item_id: newItemId,
      reason,
      ...validityWriteOptions({ scopeGoLives, validFrom })
    });
  }

  /**
   * Delete one memory item. Resolves to the service answer: `status`, `item_id`, optional
   * `garbage_collection`, and the erasure fields `erasure_incomplete` (boolean), `erasure_pending`
   * (names from `learned_names`, `ontology_ids`, `content`) and `cleanup_queued` (boolean: the
   * service kept a cleanup record and the next delete in the workspace finishes it; the item is
   * already gone, so do not retry it). When a decision went and the note it was made from stays, `source_note_kept`
   * says why: `other_author`, `still_used`, `no_right` or `not_checked`. The answer never contains note text. A 503 means the item
   * was kept: retry the same id.
   *
   * Typed `any`, as before 2.0.28, so existing code keeps compiling. For checked fields name the result yourself:
   * `const result: MemoryDeleteResult = await client.memories.delete(id)`.
   * @param {any} id - Memory item ID
   * @returns {Promise<any>} see {@link import('../../types/wire.js').MemoryDeleteResult}
   */
  async delete(id) {
    return this.api.delete(`/memory/${encodeURIComponent(id)}`);
  }

  /**
   * List memory items, optionally filtered by an exact metadata match.
   *
   * @param {object} [options]
   * @param {number} [options.limit=50]
   * @param {number} [options.offset=0]
   * @param {string|null} [options.type=null] - Exact memory type filter, applied
   *   server-side before pagination and counting (sent as `memory_type`).
   * @param {string|null} [options.metadataKey=null] - GRAPH-API-1l. Metadata key to filter
   *   on. Nested keys use dot syntax (`profile.tier`). Must be paired with `metadataValue`;
   *   sending only one half is a 422.
   * @param {string|null} [options.metadataValue=null] - Value the key must equal.
   * @param {boolean|null} [options.includeGrounding=null] - Include grounding nodes.
   *   Omit to inherit workspace then env (default OFF); false is sent explicitly.
   * @param {string[]|string|null} [options.excludeNodeCategory=null] - SVC-LIST-EXCLUDE-ENTITY-1.
   *   Stored `node_category` values to leave out (e.g. `['entity']`), sent as a repeated
   *   `exclude_node_category` param. Applied server-side before pagination, so `total`
   *   counts the filtered set. More than 20 values is a 422 (never truncated here or there).
   * @param {string|null} [options.q=null] - Case-insensitive substring match over content,
   *   applied server-side before pagination. Longer than 200 characters is a 422.
   * @param {'asc'|'desc'|null} [options.order=null] - WEB-LIST-SERVER-PARAMS-1. Sort direction by
   *   creation time. Omitted when null, so the service default (ascending) applies. Any other
   *   value is sent untouched and the service answers 422.
   * @returns {Promise<{items: object[], total: number, limit: number, offset: number, policy: {include_grounding: boolean, source: string}, skipped_rows?: number}>}
   *   `total` counts the filtered set, so it drives pagination directly. `skipped_rows`
   *   (SVC-LIST-SKIPPED-ROWS-EXPOSE-1) counts rows in scope the server could not read, left out
   *   of `items` and `total`; a destructive caller must not treat the listing as complete while
   *   it is above 0. The envelope is returned as sent: an older server omits the key, so
   *   `undefined` means "unknown", never 0.
   */
  async list({
    limit = 50,
    offset = 0,
    type = null,
    metadataKey = null,
    metadataValue = null,
    includeGrounding = null,
    excludeNodeCategory = null,
    q = null,
    order = null,
  } = {}) {
    // URLSearchParams, not string concatenation: a metadata value may legitimately
    // contain `&`, `=`, `#`, spaces, or non-ASCII, all of which would corrupt a
    // hand-built query string. Mirrors searchByMetadata below.
    const params = new URLSearchParams({ limit, offset });
    if (type !== null && type !== undefined) params.append('memory_type', type);
    if (metadataKey !== null && metadataKey !== undefined) {
      params.append('metadata_key', metadataKey);
    }
    if (metadataValue !== null && metadataValue !== undefined) {
      params.append('metadata_value', metadataValue);
    }
    if (includeGrounding !== null && includeGrounding !== undefined) {
      params.append('include_grounding', includeGrounding);
    }
    if (excludeNodeCategory !== null && excludeNodeCategory !== undefined) {
      // Repeated param, one per value, in caller order. A bare string is one value.
      const categories = Array.isArray(excludeNodeCategory) ? excludeNodeCategory : [excludeNodeCategory];
      for (const category of categories) params.append('exclude_node_category', category);
    }
    if (q !== null && q !== undefined) params.append('q', q);
    if (order !== null && order !== undefined) params.append('order', order);
    return this.api.get(`/memory/list?${params}`);
  }

  /**
   * Search for memory items.
   *
   * @param {string} query - Search query string.
   * @param {object} [options]
   * @param {number} [options.topK=5]
   * @param {boolean} [options.enableHybrid=true]
   * @param {string|null} [options.memoryType=null]
   * @param {string|null} [options.reranker=null] - Optional reranker policy override.
   * @param {boolean} [options.expertise=false] - When true (CORE-EXPERTISE-1 Phase 4a),
   *   the response shape changes from a flat list to `{results: {<expertise_type>: [items]}}`
   *   keyed by expertise type (decision, constraint, learned, opinion, reasoning, observation).
   *   Each bucket holds up to topK items.
   * @param {boolean} [options.includeConsolidated=false] - When true (CORE-CONSOLIDATE-1),
   *   include consolidated source memories (normally hidden) in results.
   * @param {boolean} [options.consolidationFirst=false] - When true (NEURO-1d), surface a
   *   consolidated summary above the scattered source memories it consolidates — best for
   *   synthesis queries. Opt-in; implies includeConsolidated.
   * @param {string|Date|null} [options.asOfDate=null] - Transaction-time travel
   *   (PLAT-AUDITABLE-MEMORY-1): return what the system believed at this
   *   ISO-8601 instant. Date objects serialize to ISO automatically.
   * @param {{site: string}|null} [options.businessScope] Exact business site, independent of security scope.
   * @param {string|Date|null} [options.validAt] Business effective instant. Omitted uses request-start now.
   * @param {boolean} [options.asOfStrict=false] - Only meaningful with asOfDate
   *   (PLAT-AUDITABLE-MEMORY-1 gap #2). Default returns results that could not be
   *   resolved, each carrying `as_of_resolution: 'unresolved'`, and summarises them
   *   in the envelope's `as_of_diagnostics`. When true the request fails with 422
   *   instead, for callers who would rather have no answer than a partial history.
   * @param {boolean} [options.includeSuperseded=false] - Keep superseded items
   *   visible in results (PLAT-AUDITABLE-MEMORY-1).
   * @param {boolean} [options.includeRetracted=false] - Keep retracted items visible
   *   in results (CORE-RETRACTED-RECALL-1). A retracted belief was withdrawn outright
   *   with no replacement, so it is a separate lifecycle state from superseded and is
   *   NOT covered by includeSuperseded. Both are inert when asOfDate is set, which
   *   retains those rows regardless.
   * @param {boolean} [options.includeArchived=false] - Keep archived items visible in
   *   results (CORE-ARCHIVED-RECALL-1). Archived items are memories the decay/prune
   *   evolvers retired, or the source an episodic-to-semantic promotion replaced.
   *   Third sibling of the two above and not covered by either: an archived item has
   *   no replacement and no version chain. Also inert when asOfDate is set. Note this
   *   default CHANGED behaviour rather than preserving it — before
   *   CORE-ARCHIVED-RECALL-1 the server read `archived` on no search path at all, so
   *   archived items were returned ranked exactly like live ones.
   * @param {boolean} [options.excludeSpeculative=false] - Exclude speculative
   *   memories from results. Sent as `exclude_speculative` only when true.
   * @param {Object|null} [options.metadataFilter=null] - Narrow the ranked results to
   *   items whose stored properties match, e.g. `{ customer_id: 'cus_8812' }` or
   *   `{ priority: { gte: 2 } }` (operators: gte, gt, lte, lt). It can only narrow your
   *   workspace's results: keys naming tenant, workspace or user scope are refused (422).
   *   The filter runs on a wider candidate pool than `topK`; when that pool still missed
   *   matches, `coverage.metadata_filter_incomplete` is true. Not supported with `expertise`.
   * @param {boolean} [options.cite=false] - When true (RECALL-CITATIONS-1), the
   *   envelope gains a `citations` array of `{n, item_id, item_type, preview, score, footnote_marker}`.
   *   Empty `citations: []` when no results — distinguishes "no results" from "no citations requested".
   * @returns {Promise<{results: Array|Object, group_roots: Object, citations?: Array, coverage?: {complete?: boolean, refill_rounds?: number, vector_scope_incomplete?: boolean, created_at_excluded_count?: number, created_at_backfilled_boundary?: string|null, metadata_filter_incomplete?: boolean, note?: string}}>}
   *   `coverage.complete === false` means the server exhausted its candidate budget before
   *   filling `topK`; eligible items may exist beyond the returned page (CORE-RECALL-SEMANTICS-1).
   *   CORE-RECALL-LINEAGE-1: the response is ALWAYS a `SearchResponse` envelope —
   *   `results` is a flat array by default and a `{bucket: [...]}` map under
   *   `expertise: true`; `group_roots` is always present (possibly `{}`) and
   *   carries `GroupRootStub`s for any lineage root_id referenced by some
   *   result's `lineage_roots` but not itself in `results`; `citations` is
   *   present only under `cite: true`. Pre-LINEAGE-1 callers who indexed into a
   *   bare array must read `response.results` instead. When `asOfDate` is set the
   *   envelope also carries `as_of_diagnostics` ({as_of, policy, unresolved_count,
   *   unresolved_item_ids, note}) and every result carries `as_of_resolution`. A
   *   result marked `'unresolved'` is PRESENT-DAY content and must not be rendered
   *   as a historical belief.
   */
  /**
   * failIfConflicted: refuses supported disagreements with a 409 `recall_conflict` APIError. A pair the check could not
   * decide throws `ConflictCheckUndecidedError` (409 `conflict_check_undecided`, `pairs`, `reason`), or, when the server
   * setting `conflict_check_unsure` is `mark`, the read succeeds and the envelope carries `conflict_check`
   * (`{ method, undecided_pairs: [{ item_ids, reason }] }`). Undecided is not a proven conflict: `item.conflict` stays null. */
  /**
   * Each result carries RerankEvidence (including expertise buckets and citation modes).
   * hopStrategy: consensus follows entities several top results agree on; relevance follows
   * best-result entities and one-off bridges; semantic asks an LLM. Omitted preserves core default.
   * since/until: ISO strings or Dates bounding created_at in [since, until), independent of asOfDate.
   * @param {any} query Search text (TypeScript reads only this last comment block, so the tags are repeated here).
   * @param {import('../../types/wire.js').MemorySearchParams} [options] Typed copy of the options above, `signal` included.
   */
  async search(query, { topK = 5, enableHybrid = true, memoryType = null, expertise = false, cite = false, decompose = false, multiHop = false, maxHops = 3, budgetMs = 1500, semanticHops = false, includeReference = false, includeConsolidated = false, consolidationFirst = false, asOfDate = null, asOfStrict = false, failIfConflicted = false, includeSuperseded = false, includeRetracted = false, includeArchived = false, excludeSpeculative = false, since = null, until = null, hopStrategy = null, channelWeights = null, reranker = null, metadataFilter = null, businessScope = null, validAt = null, signal, ...unknownOptions } = {}) {
    const body = { query, top_k: topK, enable_hybrid: enableHybrid };
    if (failIfConflicted) body.fail_if_conflicted = failIfConflicted;
    // DEV-ONBOARD-FU-SCOPED-SEARCH-NEARMISS-1: an unknown option is dropped, so a misspelt filter name
    // would search the whole workspace without a signal. Refuse the near-miss names instead.
    for (const name of Object.keys(unknownOptions)) {
      if (SEARCH_FILTER_NEAR_MISS_OPTIONS.has(name)) {
        throw new Error(`Unknown search option '${name}': the filter option is named 'metadataFilter'; scoped options are named businessScope and validAt`);
      }
    }
    // DEV-ONBOARD-FU-SCOPED-SEARCH-1: the server validates the grammar and refuses scope keys (422).
    if (metadataFilter != null) {
      if (Object.getPrototypeOf(metadataFilter) !== Object.prototype) {
        throw new Error('metadataFilter must be an object of key -> value (a plain object)');
      }
      if (Object.keys(metadataFilter).length > 0) body.metadata_filter = metadataFilter;
    }
    // lexical-contract v1: omission retains profile/default behavior, zero disables a lane.
    if (channelWeights != null) {
      const accepted = new Set(['entity-graph', 'ssg-traversal', 'semantic', 'regex-text', 'lexical', 'spreading-activation', 'facts', 'structural-semantic']);
      for (const channel of Object.keys(channelWeights)) {
        if (['contains', 'keyword-bm25'].includes(channel)) {
          throw new Error(`Channel ${channel} was removed; use lexical.`);
        }
        if (!accepted.has(channel)) throw new Error(`Unknown search channel ${channel}. Accepted: ${[...accepted].join(', ')}`);
      }
      body.channel_weights = channelWeights;
    }
    if (businessScope != null) body.business_scope = businessScope;
    if (validAt != null) body.valid_at = validAt instanceof Date ? validAt.toISOString() : validAt;
    if (reranker != null) body.reranker = reranker;
    for (const [key, value] of Object.entries({ since, until })) {
      if (value != null) body[key] = value instanceof Date ? value.toISOString() : value;
    }
    if (memoryType) body.memory_type = memoryType;
    if (expertise) body.expertise = true;
    if (cite) body.cite = true;
    if (decompose) body.decompose = true;
    if (hopStrategy != null) body.hop_strategy = hopStrategy;
    if (multiHop) body.multi_hop = true;
    if (multiHop && maxHops !== 3) body.max_hops = maxHops;
    if (multiHop && budgetMs !== 1500) body.budget_ms = budgetMs;
    if (multiHop && semanticHops) body.semantic_hops = true;
    if (includeReference) body.include_reference = true;
    if (includeConsolidated) body.include_consolidated = true; // CORE-CONSOLIDATE-1
    if (consolidationFirst) body.consolidation_first = true;   // NEURO-1d: surface summaries above their sources
    // PLAT-AUDITABLE-MEMORY-1: transaction-time travel. Date objects serialize to ISO.
    if (asOfDate) body.as_of_date = asOfDate instanceof Date ? asOfDate.toISOString() : asOfDate;
    if (asOfStrict) body.as_of_strict = true; // gap #2: 422 rather than a partial history
    if (includeSuperseded) body.include_superseded = true;
    if (includeRetracted) body.include_retracted = true; // CORE-RETRACTED-RECALL-1
    if (includeArchived) body.include_archived = true;   // CORE-ARCHIVED-RECALL-1
    if (excludeSpeculative) body.exclude_speculative = true;
    return signal ? this.api.post('/memory/search', body, { signal }) : this.api.post('/memory/search', body);
  }

  /**
   * Ask a question and get a written answer plus the evidence behind it (DIST-LITE-9).
   *
   * Where `search` hands back ranked memories for the caller to read, this returns a
   * grounded answer together with the exact memories and graph relations it was built
   * from, so a reader can check it rather than trust it. The evidence list is the
   * retrieved set captured before the model ran, so a citation cannot be invented.
   *
   * The same request and response shape is served by the lite daemon on port 9014 and
   * by the hosted API, which is what lets `AskPanel` from `@smartmemory/graph` point at
   * either without changing.
   *
   * There is no fallback answer: a 502 comes back when the configured LLM errors or
   * returns nothing, rather than a synthesized reply.
   *
   * `used_evidence_ids` lists the evidence ids the answer cites, in first-cited order.
   * When nothing matches (no model call is made), `answer` is "No stored record matches
   * this question."; when the model cites none of its evidence, it is "The answer could not
   * be tied to a stored record." In both cases `grounded` is false.
   *
   * `decision` (hosted, SAME-ANSWER-U4) is the current decision that matches the question, built from
   * the stored record: the rule verbatim, the rules it replaced and the recorded reason. It is also
   * evidence item 1. It is null when no current decision matches; show it above the prose when set.
   * On a question about one day ("on 1 January 2026") it is the decision in force on that day, which may
   * have been replaced since: `in_force_on` is that day (YYYY-MM-DD) and `status` may be `superseded`;
   * `in_force_on` is absent on any other question. `rationale` is the decision's recorded rationale
   * (empty when none) (BUG-ASK-LIMIT1-SOURCE-NOTE-OUTRANKS-DECISION-1).
   * `lanes_failed` names the search lanes that failed for this answer (`decision-match` when the
   * decision match could not be read); non-empty means the answer may be partial.
   * `related_decisions` and `related_notes` (hosted, DEMO-1204-ASK-RELATED-LISTS-1) list, as `{id, text}`, the related
   * decisions and notes the `answer` string quotes when no decision is recorded (`answers.no_decision = strict`), same
   * order; `answer_lead` is then the opening sentence. Show the lead, then each list one item per line. They are empty
   * (and `answer_lead` null) on every other answer, and absent from Lite and older servers: show `answer` then.
   * `answer_notice` (same unit) holds any lines added to the end of `answer` after it was composed (a waiting
   * suggested rule): show it below the lists.
   *
   * @param {string} question - The natural-language question.
   * @param {Object} [options]
   * @param {number} [options.limit=5] - How many memories to retrieve as evidence (1-50).
   * @param {boolean} [options.reasoning=true] - When false, `reasoning` comes back empty.
   * @returns {Promise<{answer: string, reasoning: string, evidence: Array<{item_id: string, content: string, memory_type: (string|null), created_at: (string|null)}>, relations: Array<{source: string, type: string, target: string, source_id: string, target_id: string}>, used_evidence_ids: Array<string>, grounded: boolean, decision: ({decision_id: string, content: string, status: string, effective_at: string, replaced: Array<{decision_id: string, content: string, reason: string}>, reason: string, match: string, rationale: string, in_force_on: (string|undefined)}|null), lanes_failed: Array<string>, answer_lead?: (string|null), related_decisions?: Array<{id: string, text: string}>, related_notes?: Array<{id: string, text: string}>, answer_notice?: (string|null)}>}
   *   Relation rows carry both display labels and graph node ids; combine them as
   *   `${source_id}->${target_id}:${type}` to address the edge in a graph view.
   */
  async ask(question, { limit = 5, reasoning = true } = {}) {
    const body = { question, limit };
    // Omit the default so this client, the Python SDK and the lite daemon all put the
    // same body on the wire for the same call.
    if (reasoning !== true) body.reasoning = reasoning;
    return this.api.post('/memory/ask', body);
  }

  /**
   * `ask`, streamed (`POST /memory/ask/stream`, PERF-FIX-ASK-STREAM-1): yields `{ event, data }` as they arrive.
   *
   * Events, in order: `facts` once, before the server calls the model (`evidence`, `relations`, `decision`,
   * `lanes_failed`, the hosted no-decision fields, and `answer_pending`: true when the model is called next); then
   * `answer_delta` (`{ text }`) zero or more times, the answer's words as the model writes them, never the reasoning;
   * then `done` once, exactly the object `ask` resolves to for the same question. Show `done`'s answer at the end: the
   * deltas are only an early view of it.
   *
   * Errors are `ask`'s: an `APIError` before the first event (a refused question, a server error), or in place of
   * `done` when the server ends the stream with an `error` event (for example the model failed after the facts were
   * sent). After such an error, drop the facts you showed.
   *
   * Hide rule: a question already in flight when a workspace is hidden may finish; every question started after the
   * hide is refused. Nothing after the server's final recheck fails open: when it fails, the stream ends with `error`
   * (thrown here), never `done`. Facts already received are not recalled by a later hide.
   *
   * @param {string} question
   * @param {{ limit?: number, reasoning?: boolean, signal?: AbortSignal }} [options]
   * @returns {AsyncGenerator<{event: 'facts'|'answer_delta'|'done', data: object}>}
   * @example
   * for await (const { event, data } of client.memory.askStream('When does the Team plan launch?')) {
   *   if (event === 'facts') showEvidence(data.evidence);
   *   else if (event === 'answer_delta') appendWords(data.text);
   *   else if (event === 'done') showAnswer(data.answer);
   * }
   */
  async *askStream(question, { limit = 5, reasoning = true, signal } = {}) {
    const body = { question, limit };
    if (reasoning !== true) body.reasoning = reasoning;
    const response = await this.api.request('/memory/ask/stream', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { Accept: 'text/event-stream' },
      ...(signal ? { signal } : {}),
      __rawResponse: true
    });
    for await (const frame of readEvents(response, signal)) {
      if (frame.event === 'error') {
        const status = Number(frame.data?.status) || 500;
        const errorBody = frame.data?.body ?? {};
        const detail = errorBody?.detail;
        throw new APIError(typeof detail === 'string' ? detail : `HTTP ${status}`, status, errorBody);
      }
      yield frame;
      if (frame.event === 'done') return;
    }
  }

  /**
   * Get the complete audit answer for one memory (PLAT-AUDITABLE-MEMORY-1).
   *
   * Returns the explain-contract shape: identity + origin tier, every belief
   * the system held over time (with chain hashes), supersession in both
   * directions, lineage roots, decision provenance, and chain verification.
   * A `chain_verified` of `null` means nothing to verify (legacy or
   * unversioned) — it is NOT a tamper warning.
   *
   * @param {string} memoryId - Memory item ID.
   * @returns {Promise<object>} Explain response
   *   (docs/features/PLAT-AUDITABLE-MEMORY-1/explain-contract.json).
   */
  async explain(memoryId) {
    return this.api.get(`/memory/${encodeURIComponent(memoryId)}/explain`);
  }

  async getWorkingContext(sessionId, query, { k = 20, maxTokens = null, strategy = null } = {}) {
    const body = {
      session_id: sessionId,
      query,
      k,
    };
    if (maxTokens !== null && maxTokens !== undefined) body.max_tokens = maxTokens;
    if (strategy !== null && strategy !== undefined) body.strategy = strategy;
    return this.api.post('/memory/context', body);
  }

  async searchAdvanced(query, { algorithm = 'query_traversal', maxResults = 15, useSSG = true } = {}) {
    return this.api.post('/memory/search/advanced', {
      query,
      algorithm,
      max_results: maxResults,
      use_ssg: useSSG
    });
  }

  /**
   * Ingest content through the full extraction pipeline.
   *
   * Resolves to a 2.0 save receipt (`SaveReceipt`, `subject.kind` `item_save`), not the 1.x
   * `created`/`unchanged`/`replaced`/`held` body. The receipt only says the save was admitted:
   * wait for the terminal outcome with {@link MemoryAPI#awaitReceipt}, then read what extraction
   * kept from the receipt `result`.
   *
   * @param {string} content
   * `wait: 'extracted'` holds the call until the model reader is done (the receipt's `processing_stage` is
   * `'extracted'`); `'stored'` or omitted returns once the note is stored (INGEST-BG-SDK-1).
   *
   * @param {{profileName?: string|null, extractorName?: string, context?: object, wait?: 'stored'|'extracted'|null, idempotencyKey?: string}} [options]
   * @returns {Promise<import('./receipt.js').SaveReceipt>}
   */
  async ingest(content, { profileName = null, extractorName = 'llm', context = {}, wait = null, idempotencyKey } = {}) {
    const body = {
      content,
      profile_name: profileName,
      extractor_name: extractorName,
      context
    };
    applyWait(body, wait, true);
    return this._save('/memory/ingest', body, { idempotencyKey, legacyBridge: true }); // TODO(SVC-INGEST-WAIT-STATUS-1)
  }

  async getLineage(id) {
    return this.api.get(`/memory/${encodeURIComponent(id)}/lineage`);
  }

  async getLinks(id) {
    return this.api.get(`/memory/${encodeURIComponent(id)}/links`);
  }

  /**
   * Find memory items by exact metadata match.
   *
   * @deprecated GRAPH-API-1l — use {@link MemoryAPI#list} with `metadataKey` /
   *   `metadataValue` instead. It applies the same filter but adds pagination and an
   *   exact `total`. This method still works and its behaviour is unchanged; the two
   *   endpoints return slightly different item shapes, so migrate deliberately rather
   *   than by find-and-replace.
   */
  async searchByMetadata(metadataKey, metadataValue, { memoryType = null, limit = 25, since = null, until = null } = {}) {
    const params = new URLSearchParams({
      metadata_key: metadataKey,
      metadata_value: metadataValue,
      limit,
    });
    for (const [key, value] of Object.entries({ since, until })) {
      if (value != null) params.append(key, value instanceof Date ? value.toISOString() : value);
    }
    if (memoryType) params.append('memory_type', memoryType);
    return this.api.get(`/memory/by-metadata?${params}`);
  }

  /**
   * A memory's graph neighbours. A decision that replaced another also lists the links it inherits.
   * @param {string} id
   * @returns {Promise<{neighbors: import('./linkTypes.js').NeighborRow[]}>}
   */
  async getNeighbors(id) {
    return this.api.get(`/memory/${encodeURIComponent(id)}/neighbors`);
  }

  async getSummary() {
    return this.api.get('/memory/summary');
  }

  /**
   * Ingest conversation turns. Resolves to a 2.0 save receipt (see {@link MemoryAPI#create}).
   * @returns {Promise<import('./receipt.js').SaveReceipt>}
   */
  async ingestConversation(turns, {
    sessionBoundaries = null, conversationId = null, sessionDates = null,
    turnsPerChunk = 15, maxChunkChars = 12000, maxConcurrent = 4, context = null, idempotencyKey
  } = {}) {
    const body = { turns, turns_per_chunk: turnsPerChunk, max_chunk_chars: maxChunkChars, max_concurrent: maxConcurrent };
    if (sessionBoundaries) body.session_boundaries = sessionBoundaries;
    if (conversationId) body.conversation_id = conversationId;
    if (sessionDates) body.session_dates = sessionDates;
    if (context !== null) body.context = context;
    return this._save('/memory/ingest/conversation', body, { idempotencyKey });
  }

  /**
   * Ingest a document from a public HTTP(S) URL. The service fetches the URL;
   * it does not accept document text or a title on this route.
   *
   * @param {string} source - Public http:// or https:// document URL.
   * @param {Object} [options]
   * @param {string} [options.sourceType] - html | pdf | docx | txt | markdown | auto.
   * @param {number} [options.chunkSize] - Maximum characters per chunk (100-50000).
   * @param {string} [options.chunkStrategy] - paragraph | sentence | markdown | recursive.
   * @param {boolean} [options.reference] - Mark nodes as reference material.
   * @param {Object} [options.context] - Ingestion context.
   * @param {string} [options.idempotencyKey] - Reuse a persisted key for an explicit later retry.
   * Resolves to a 2.0 save receipt (`subject.kind` `document_save`; `receipt.document_id`).
   * The deprecated `(content, { source, title })` form is accepted when
   * `options.source` is an HTTP(S) URL. Its content and title are ignored.
   */
  async ingestDocument(source, { source: legacySource, sourceType, chunkSize, chunkStrategy, reference, context, idempotencyKey } = {}) {
    if (!isHttpUrl(source)) {
      if (!isHttpUrl(legacySource)) {
        throw new TypeError('ingestDocument source must be an http:// or https:// URL string');
      }
      source = legacySource;
      if (!warnedLegacyDocumentIngest) {
        diag.warn('ingestDocument(content, { source }) is deprecated; content and title are ignored by the service. Pass the URL as the first argument.');
        warnedLegacyDocumentIngest = true;
      }
    }
    const body = { source };
    if (sourceType != null) body.source_type = sourceType;
    if (chunkSize != null) body.chunk_size = chunkSize;
    if (chunkStrategy != null) body.chunk_strategy = chunkStrategy;
    if (reference != null) body.reference = reference;
    if (context != null) body.context = context;
    return this._save('/memory/ingest/document', body, { idempotencyKey });
  }

  /**
   * Import a ChatGPT or Claude conversation export (DIST-CHAT-IMPORT-1).
   *
   * Conversations run through the normal conversation pipeline, so entities and
   * relations are extracted exactly as for a live conversation. Items land with
   * origin `import:chatgpt_export` / `import:claude_export` — tier 1, so they are
   * recallable, and dedupe-eligible, so re-uploading a later export updates the
   * overlap rather than duplicating it.
   *
   * @param {Blob|File} file - The vendor .zip as downloaded, or its conversations.json.
   * @param {object}  [options]
   * @param {string}  [options.sourceFormat='auto'] - 'auto' | 'chatgpt' | 'claude'.
   * @param {number}  [options.maxConversations=25] - Cap on conversations ingested (1-200).
   *   The import is synchronous and each conversation runs the full pipeline, so this
   *   bound is real. Longest conversations are kept first.
   * @returns {Promise<object>} `{ source_format, conversations_imported,
   *   conversations_failed, turns_imported, items_created, warnings }`. Always check
   *   `warnings` — a non-empty list means something was capped, skipped, or degraded
   *   even though the call succeeded.
   */
  async importChatExport(file, { sourceFormat = 'auto', maxConversations = 25 } = {}) {
    const body = new FormData();
    body.append('file', file, file.name || 'conversations.json');
    body.append('source_format', sourceFormat);
    body.append('max_conversations', String(maxConversations));
    return this.api.post('/memory/import/chat-export', body);
  }

  /** List supported chat-export formats and how a user obtains each export. */
  async chatExportFormats() {
    return this.api.get('/memory/import/chat-export/formats');
  }

  /**
   * Upload already-parsed code entities and relations for a repository.
   * The caller parses files locally (as the MCP and CLI do) before upload.
   * `repoIdentity` ('remote:<normalized remote>' or 'path:<sha256>', CODE-INDEXER-HARDEN-1)
   * makes the service refuse (HTTP 422) a repo name owned by a different checkout.
   * @param {{repo: string, entities: object[], relations?: object[], commitHash?: string|null, repoIdentity?: string|null}} request
   * @returns {Promise<{entities_created: number, edges_created: number, embeddings_generated: number, commit_hash: string, replaced: boolean}>}
   */
  async codeIndex({ repo, entities, relations = [], commitHash = null, repoIdentity = null }) {
    if (typeof repo !== 'string' || !repo.trim()) {
      throw new TypeError('repo must be a non-empty string');
    }
    if (!Array.isArray(entities)) {
      throw new TypeError('entities must be an array');
    }
    const body = { repo, entities, relations, commit_hash: commitHash };
    if (repoIdentity !== null && repoIdentity !== undefined) {
      body.repo_identity = repoIdentity;
    }
    return this.api.post('/memory/code/index', body);
  }

  async codeSearch(query, { entityType = null, repo = null, limit = 20, semantic = false } = {}) {
    const params = new URLSearchParams({ query, limit, semantic });
    if (entityType) params.append('entity_type', entityType);
    if (repo) params.append('repo', repo);
    return this.api.get(`/memory/code/search?${params}`);
  }

  /**
   * Code entity plus 1-hop graph context. `entityName` matches a stored name or qualified
   * name exactly or as a dotted suffix ('run' finds 'Svc.run'). Several matches reject with
   * HTTP 409 whose `detail.candidates` lists them; pass `filePath` or `itemId` to choose one.
   */
  async codeContext(entityName, { repo = null, filePath = null, itemId = null } = {}) {
    const params = new URLSearchParams({ entity_name: entityName });
    if (repo) params.append('repo', repo);
    if (filePath) params.append('file_path', filePath);
    if (itemId) params.append('item_id', itemId);
    return this.api.get(`/memory/code/context?${params}`);
  }

  /**
   * Find unreferenced code entities in a repository.
   * CODE-INDEXER-HARDEN-1 U6 options are opt-in and sent only when set, so a default call is unchanged.
   * @param {string} repo Repository to scan.
   * @param {{includeExported?: boolean, productionOnly?: boolean}} [options]
   *   includeExported: also report exported functions with no counted caller.
   *   productionOnly: count only callers in non-test files as liveness.
   * The flags are independent: includeExported reports exported functions with no counted caller, and test callers
   * count unless productionOnly is on, so an exported function used only by tests is reported only when BOTH flags are on.
   */
  async codeDeadCode(repo, { includeExported = false, productionOnly = false } = {}) {
    let path = `/memory/code/dead-code?repo=${encodeURIComponent(repo)}`;
    if (includeExported) path += '&include_exported=true';
    if (productionOnly) path += '&production_only=true';
    return this.api.get(path);
  }

  /** Trace code dependencies. Name matching and the 409 ambiguity response match `codeContext`. */
  async codeDependencies(entityName, { direction = 'both', repo = null, filePath = null, itemId = null } = {}) {
    const params = new URLSearchParams({ entity_name: entityName, direction });
    if (repo) params.append('repo', repo);
    if (filePath) params.append('file_path', filePath);
    if (itemId) params.append('item_id', itemId);
    return this.api.get(`/memory/code/dependencies?${params}`);
  }

  async getPlan(planId) {
    return this.api.get(`/memory/plans/${planId}`);
  }

  async updatePlanTask(planId, { taskId, status }) {
    return this.api.patch(`/memory/plans/${planId}/task`, { task_id: taskId, status });
  }

  async completePlan(planId, { graduate = false } = {}) {
    return this.api.post(`/memory/plans/${planId}/complete`, { graduate });
  }

  async failPlan(planId, reason) {
    return this.api.post(`/memory/plans/${planId}/fail`, { reason });
  }

  /**
   * Save where work stopped (CORE-PLAN-NEXT-LOOP-1). Append only: an earlier checkpoint is never edited.
   * `body` is the contract's SaveCheckpointRequest: `progress` and `next_action` are required; `thread`, `plan_id`,
   * `blocker`, `sources`, `visibility`, `created_by` and `agent_id` are optional.
   * A refusal is an `APIError` whose `detail.detail.code` is `checkpoint_invalid` (with `field`), `plan_not_found`,
   * `next_action_not_ready` (with `unmet_dependencies`) or `checkpoints_off`.
   * An answer that names no stored checkpoint rejects with `UnsupportedReceiptError`, code `write_outcome_unknown`:
   * the save may or may not have been stored, so look at the thread before saving again.
   * @param {Record<string, any>} body
   */
  async saveCheckpoint(body) {
    refuseEmptySelectors({ thread: body?.thread, plan_id: body?.plan_id });
    let saved = null;
    try {
      saved = await this.api.post('/memory/checkpoints', body);
    } catch (error) {
      // A success reply that could not be read is as unconfirmed as an empty one. A refusal stays as it is.
      if (error?.code !== 'invalid_response' && error?.detail !== 'invalid_response') throw error; // diag-door: sdk-made-or-caller-reason
    }
    if (saved?.kind !== 'stored' || !CHECKPOINT_ID.test(String(saved?.checkpoint_id))) {
      throw new UnsupportedReceiptError(
        'Checkpoint save is unconfirmed: the answer named no stored checkpoint, so it may or may not have been '
          + 'stored. Call getLatestCheckpoint() and look at the thread before saving again.',
        'write_outcome_unknown',
      );
    }
    return saved;
  }

  /**
   * The checkpoint to resume from: `{state: 'found'|'derived'|'none', checkpoint}`. `none` means nothing was saved.
   * @param {{thread?: string, planId?: string}} [options]
   */
  async getLatestCheckpoint({ thread, planId } = {}) {
    refuseEmptySelectors({ thread, plan_id: planId });
    const params = new URLSearchParams();
    if (thread != null) params.append('thread', thread);
    if (planId != null) params.append('plan_id', planId);
    const query = params.toString();
    return this.api.get(`/memory/checkpoints/latest${query ? `?${query}` : ''}`);
  }

  /**
   * Stored checkpoints on a thread, newest first: `{thread, checkpoints}`.
   * @param {{thread?: string, limit?: number}} [options]
   */
  async listCheckpoints({ thread = 'default', limit = 10 } = {}) {
    refuseEmptySelectors({ thread });
    const params = new URLSearchParams({ thread, limit: String(limit) });
    return this.api.get(`/memory/checkpoints?${params}`);
  }

  /**
   * One checkpoint by id. Not there for this caller: `APIError` 404 `checkpoint_not_found`.
   * @param {string} checkpointId - `ckpt_` and 12 hex characters; anything else throws before a request is made.
   */
  async getCheckpoint(checkpointId) {
    if (!CHECKPOINT_ID.test(String(checkpointId))) {
      throw new Error(`Invalid checkpoint id ${JSON.stringify(checkpointId)}`);
    }
    return this.api.get(`/memory/checkpoints/${checkpointId}`);
  }

  async link(sourceId, targetId, linkType = 'RELATED') {
    return this.api.post('/memory/link', {
      source_id: sourceId,
      target_id: targetId,
      link_type: linkType
    });
  }

  async enrich(itemId, routines = []) {
    return this.api.post(`/memory/${encodeURIComponent(itemId)}/enrich`, {
      item_id: itemId,
      routines
    });
  }

  /**
   * Request personalization.
   *
   * The endpoint currently returns HTTP 501 because
   * CORE-PERSONALIZATION-CONTRACT-1 is not implemented.
   */
  async personalize(traits = {}, preferences = {}) {
    return this.api.post('/memory/personalize', { traits, preferences });
  }

  /**
   * Reinforce recalled memory items with explicit feedback.
   *
   * Bumps `retention_score` immediately and, for `helpful` outcomes with multiple
   * items, strengthens the `CO_RETRIEVED` edges between every pair — feeding into
   * the Hebbian co-retrieval evolver.
   *
   * @param {string[]} itemIds - Item IDs returned by a prior `search()` call (1-50).
   * @param {'helpful'|'misleading'|'neutral'} outcome - Feedback signal.
   * @param {string|null} [query] - Original query that produced these results.
   * @returns {Promise<{updated: number, edges_strengthened: number, outcome: string}>}
   */
  async feedback(itemIds, outcome, query = null) {
    const body = { item_ids: itemIds, outcome };
    if (query !== null && query !== undefined) body.query = query;
    return this.api.post('/memory/feedback', body);
  }

  /**
   * Request grounding for a memory item.
   *
   * The endpoint currently returns HTTP 501 because
   * CORE-GROUND-ROUTE-CONTRACT-1 is not implemented.
   */
  async ground(itemId, sourceUrl, validation = null) {
    return this.api.post(`/memory/${encodeURIComponent(itemId)}/ground`, {
      item_id: itemId,
      source_url: sourceUrl,
      validation
    });
  }

  async clearAll(nuclear = false) {
    return this.api.delete(`/memory/clear-all?nuclear=${nuclear}`);
  }

  // --- Temporal ---

  async getHistory(itemId, { startTime = null, endTime = null, limit = 100 } = {}) {
    let url = `/memory/temporal/${itemId}/history?limit=${limit}`;
    if (startTime) url += `&start_time=${startTime}`;
    if (endTime) url += `&end_time=${endTime}`;
    return this.api.get(url);
  }

  async timeTravel(timestamp, { query = null, limit = 100 } = {}) {
    let url = `/memory/temporal/at/${timestamp}?limit=${limit}`;
    if (query) url += `&query=${encodeURIComponent(query)}`;
    return this.api.get(url);
  }

  async getItemAtTime(itemId, timestamp) {
    return this.api.get(`/memory/temporal/${itemId}/at/${timestamp}`);
  }

  async getChanges(itemId, { since = null, until = null, changeType = null } = {}) {
    let url = `/memory/temporal/${itemId}/changes`;
    const params = [];
    if (since) params.push(`since=${since}`);
    if (until) params.push(`until=${until}`);
    if (changeType) params.push(`change_type=${changeType}`);
    if (params.length) url += `?${params.join('&')}`;
    return this.api.get(url);
  }

  async compareVersions(itemId, v1, v2) {
    return this.api.post(`/memory/temporal/${itemId}/compare?v1=${v1}&v2=${v2}`);
  }

  async rollback(itemId, { toVersion = null, toTime = null } = {}) {
    let url = `/memory/temporal/${itemId}/rollback`;
    const params = [];
    if (toVersion !== null) params.push(`to_version=${toVersion}`);
    if (toTime) params.push(`to_time=${toTime}`);
    if (params.length) url += `?${params.join('&')}`;
    return this.api.post(url);
  }

  // --- Clustering ---

  async runClustering(distanceThreshold = 0.1, dryRun = false) {
    return this.api.post(`/memory/clustering/run?distance_threshold=${distanceThreshold}&dry_run=${dryRun}`);
  }

  async getClusteringStats() {
    return this.api.get('/memory/clustering/stats');
  }
}
