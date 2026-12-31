// Hand-written request and reply types for `@smartmemory/sdk-js` (SDK-JS-NODE-CALLER-1). The class and function
// declarations under `types/gen/` are generated from the `src` JSDoc by `scripts/build-types.mjs`; the JSDoc names the
// types below. The two augmentations at the end add fields the runtime sets outside the class bodies, where the
// declaration generator cannot see them.

/** Replacement for `fetch`, used for every request the client makes. */
export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export interface SmartMemoryClientConfig {
  /** API base URL, or a zero-arg function returning the current one. */
  apiBaseUrl: string | (() => string);
  /** Static API key. Selects `apiKey` mode (no token refresh). */
  apiKey?: string;
  mode?: 'apiKey' | 'sso' | 'token' | (string & {});
  /**
   * Where tokens live. Default `'localStorage'`, or `'memory'` for an `apiKey` client. The active workspace is
   * always kept in this client only, never in storage.
   */
  storage?: 'localStorage' | 'sessionStorage' | 'memory' | (string & {});
  /**
   * Keep the workspace picked last as a stored preference (`smart_memory_workspace_preference`). It becomes active
   * again only through `restoreWorkspacePreference()` (cookie sessions: `bootstrapSession()`), after this credential
   * is checked there. While a stored preference is checked in `bootstrapSession()` the account default is not made
   * active, and if the check fails no workspace is active until the app chooses one. Default false.
   */
  persistWorkspace?: boolean;
  useCookieAuth?: boolean;
  endpoints?: Record<string, string>;
  tokenKeys?: Record<string, string>;
  /** Replaces global `fetch` for every request. */
  fetchFn?: FetchFn;
  [key: string]: unknown;
}

/** Options accepted as the trailing argument of a cancellable call. */
export interface RequestSignalOptions {
  /** Cancels the request. An aborted call rejects with the original `AbortError`, not an `APIError`. */
  signal?: AbortSignal;
}

/** Where a verdict's rule came from (all six fields required by the service, `smartmemory/policy/events.py`). */
export interface PolicyVerdictSource {
  record_id: string;
  memory_type: string;
  version: number;
  content_hash: string;
  chain_hash: string;
  workspace_id: string;
  [key: string]: unknown;
}

/** One entry of `rules_evaluated` (`rule_id`, `source`, `met` and `predicate_type` required by the service). */
export interface PolicyVerdict {
  rule_id: string;
  source: PolicyVerdictSource;
  met: boolean;
  predicate_type: 'deterministic' | 'verified' | 'judged';
  evidence_digest?: string;
  [key: string]: unknown;
}

interface PolicyEnforcementEventBase {
  event_id: string;
  run_id: string;
  bundle_id: string;
  runner: 'local' | 'hosted';
  /** ISO 8601 instant. */
  occurred_at: string;
  outcome: string;
  resolved_by: 'agent' | 'human';
  [key: string]: unknown;
}

/**
 * Body of `POST /memory/policy/events`. `guard_transition` and `flow_terminal` need at least one verdict;
 * `gate_resolution` may carry none (the service's `rules_evaluated_required` check).
 */
export type PolicyEnforcementEvent =
  | (PolicyEnforcementEventBase & { kind: 'guard_transition' | 'flow_terminal'; rules_evaluated: [PolicyVerdict, ...PolicyVerdict[]] })
  | (PolicyEnforcementEventBase & { kind: 'gate_resolution'; rules_evaluated: PolicyVerdict[] });

/** Reply of `POST /memory/policy/events`. `edges` is the COUNT of source edges, not a list. */
export interface PolicyEnforcementEventResult {
  event_id: string;
  item_id: string;
  version: number | null;
  chain_hash: string | null;
  /** `true` on first record, `false` on an idempotent replay of the same event. */
  created: boolean;
  edges: number;
  event_digest: string;
  missing_sources: string[];
  /** Present (`'unlinked'`) when every cited source is missing. */
  outcome_integrity?: 'unlinked';
  [key: string]: unknown;
}

export interface MemoryCreateParams extends RequestSignalOptions {
  content: string;
  memoryType?: string;
  metadata?: Record<string, unknown> | null;
  usePipeline?: boolean;
  profileName?: string | null;
  conversationContext?: Record<string, unknown> | null;
  embed?: boolean | null;
  extractDecisions?: boolean | null;
  /** `'stored'` returns once the note is stored, `'extracted'` after the model reader is done. Omitted: the service default. */
  wait?: 'stored' | 'extracted' | undefined;
  /** 1-128 chars of `[A-Za-z0-9._:-]`. Minted when omitted. */
  idempotencyKey?: string;
}

/** What `MemoryAPI.delete` resolves to. The method itself is typed `any`; name this type to have the fields checked. */
export interface MemoryDeleteResult {
  status: string;
  item_id: string;
  /** `true` when something learned from the note is not erased yet. */
  erasure_incomplete?: boolean;
  /** What is left: names from `learned_names`, `ontology_ids`, `content`. */
  erasure_pending?: string[];
  /** The service kept a cleanup record; the next delete in the workspace finishes it. Do not retry the item. */
  cleanup_queued?: boolean;
  /** Only when a decision went and the note it was made from stays: why. `still_used` never says by which decision. */
  source_note_kept?: 'other_author' | 'still_used' | 'no_right' | 'not_checked';
  garbage_collection?: any;
  [key: string]: any;
}

/** What `MemoryAPI.update` changes. `properties`, when given, takes precedence over `content` and `metadata`. */
export interface MemoryUpdateFields {
  /** Replaces the content. */
  content?: string | undefined;
  /** Deep-merged with the existing metadata. */
  metadata?: Object | undefined;
  /** Direct node-property dict. */
  properties?: Object | undefined;
  /** `merge` (default) overlays new properties; `replace` replaces all, keeping memory_type and node_category. */
  write_mode?: 'merge' | 'replace' | undefined;
}

/** The `MemoryAPI.update` answer when the edit waits for review (202). The note is unchanged until a person approves it. */
export interface HeldForReviewResult {
  status: 'held_for_review';
  review_id: string;
  item_id: string;
  user_id?: string;
  tenant_id?: string;
  workspace_id?: string;
  team_id?: string;
}

export interface MemorySearchParams extends RequestSignalOptions {
  topK?: number;
  enableHybrid?: boolean;
  memoryType?: string | null;
  expertise?: boolean;
  cite?: boolean;
  decompose?: boolean;
  multiHop?: boolean;
  maxHops?: number;
  budgetMs?: number;
  semanticHops?: boolean;
  includeReference?: boolean;
  includeConsolidated?: boolean;
  consolidationFirst?: boolean;
  asOfDate?: string | Date | null;
  asOfStrict?: boolean;
  failIfConflicted?: boolean;
  includeSuperseded?: boolean;
  includeRetracted?: boolean;
  includeArchived?: boolean;
  excludeSpeculative?: boolean;
  since?: string | Date | null;
  until?: string | Date | null;
  hopStrategy?: string | null;
  channelWeights?: Record<string, number> | null;
  reranker?: string | null;
  metadataFilter?: Record<string, unknown> | null;
  businessScope?: unknown;
  validAt?: string | Date | null;
}

// ---- Types & patterns review (ontology-review-contract.json) ---------------------------------------------------

export type OntologyTier = 'working' | 'proposed' | 'confirmed' | 'retired';

/** One entry of the decision log of a type. */
export interface OntologyDecision {
  /** `undoOntologyDecision` names it. */
  id: string;
  action: 'approve' | 'reject' | 'edit_promote' | 'merge' | 'undo';
  /** `name` is null when it is not known any more. */
  by: { name: string | null; kind: 'person' | 'agent' | 'former_member' | 'unknown' };
  /** ISO 8601, UTC. */
  at: string;
  tier_before: OntologyTier;
  tier_after: OntologyTier;
  /** Only with `undo`: the id of the entry it took back, else null. */
  undoes: string | null;
  undoable: boolean;
}

/** A note behind a type or a pattern. `cut`: the text is longer than what is shown. */
export interface OntologyNote {
  id: string;
  text: string;
  cut: boolean;
  date: string | null;
}

export interface OntologyPagePattern {
  stored?: number;
  name: string;
  entity_type: string;
  origin: 'shared' | 'person' | 'learned';
}

// ---- Fields set outside the class bodies ----------------------------------------------------------------------

declare module './gen/errors/APIError.js' {
  interface APIError {
    /** Set on a failed save: reuse it for an explicit retry. */
    idempotencyKey?: string;
    /** Set on a failed save: what each attempt saw, 0 = transport loss, else the HTTP status. */
    attemptStatuses?: number[];
    /** Set on a failed save: an earlier attempt got no answer, a timeout or a 5xx, so it may be stored. */
    earlierAttemptMayHaveStored?: boolean;
    /** Seconds-form `Retry-After` of a 429 or 503, in milliseconds. */
    retryAfterMs?: number;
    /** Set by the Types & patterns methods of `OntologyAPI`: the contract's error code, null when none was sent. */
    code?: string | null;
    /** Set by the pack rules methods of `OntologyAPI`, with `code`: why it was refused, in words. */
    reasons?: string[];
    /** Set with `code`: the decision that stands now, with who, what and when, else null. */
    decision?: import('./wire.js').OntologyDecision | null;
  }
}

declare module './gen/api/receipt.js' {
  /** Wire fields are copied as sent (`run_id`, `status_url`, ...); a legacy receipt carries `null` for both. */
  interface SaveReceipt {
    run_id?: string | null;
    status_url?: string | null;
    [key: string]: any;
  }
}

// Keeps the helper interface above out of the module's exports.
export {};