// Hand-written types for `@smartmemory/sdk-js/core` (SDK-JS-NODE-CALLER-1). One declaration per value export of
// `src/core.js` (28 names); `tests/unit/typesExports.test.js` compares this list with what Node enumerates.
// Calls the caller path uses (policy event, create, search, get) are fully typed; other API classes keep
// `any`-shaped methods until they get their own declarations.

/** Replacement for `fetch`, used for every request the client makes. */
export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export interface SmartMemoryClientConfig {
  /** API base URL, or a zero-arg function returning the current one. */
  apiBaseUrl: string | (() => string);
  /** Static API key. Selects `apiKey` mode (no token refresh). */
  apiKey?: string;
  mode?: 'apiKey' | 'sso' | 'token' | (string & {});
  /** Where tokens and the workspace id live. Servers use `'memory'`. */
  storage?: 'localStorage' | 'sessionStorage' | 'memory' | (string & {});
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

export declare class APIError extends Error {
  constructor(message: string, status?: number, detail?: unknown);
  name: string;
  /** HTTP status; 0 for a network error. */
  status: number;
  detail: any;
  /** Set on a failed save: reuse it for an explicit retry. */
  idempotencyKey?: string;
  /** Seconds-form `Retry-After` of a 429 or 503, in milliseconds. */
  retryAfterMs?: number;
}

/** The fields the service requires on every enforcement event (`smartmemory/policy/events.py`, `_REQUIRED_EVENT_FIELDS`). */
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

/** Instance type of `client.policy`. The class itself is not a package export. */
export interface PolicyClient {
  getBundle(options?: {
    workflow?: string | null;
    domain?: string | null;
    statuses?: string[] | null;
    asOf?: string | null;
  }): Promise<any>;
  recordEnforcementEvent(
    event: PolicyEnforcementEvent,
    options?: RequestSignalOptions,
  ): Promise<PolicyEnforcementEventResult>;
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
  /** 1-128 chars of `[A-Za-z0-9._:-]`. Minted when omitted. */
  idempotencyKey?: string;
}

/** A save receipt. Wire fields are read as sent (`run_id`, `status_url`, ...); a legacy receipt carries `null` for both. */
export declare class SaveReceipt {
  /** @param raw A receipt body that already passed `decodeReceipt`. */
  constructor(raw: Record<string, any>);
  readonly item_id: string | undefined;
  readonly document_id: string | undefined;
  readonly generation_id: string | undefined;
  readonly occurrence_id: string | undefined;
  readonly status: string | null | undefined;
  run_id?: string | null;
  status_url?: string | null;
  [key: string]: any;
  toString(): string;
  toJSON(): Record<string, any>;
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

// ---- Auth ------------------------------------------------------------------------------------------------------

export declare class AuthCore {
  constructor(config: SmartMemoryClientConfig);
  apiBaseUrl: string;
  [member: string]: any;
}
export declare class TokenManager {
  constructor(options?: { storage?: string; keys?: Record<string, string> });
  [member: string]: any;
}
export declare class RefreshManager {
  constructor(options: Record<string, any>);
  [member: string]: any;
}
export declare class SSOManager {
  constructor(options: { webAppUrl: string; allowedHosts?: string[]; tokenManager: TokenManager });
  [member: string]: any;
}

// ---- API classes -----------------------------------------------------------------------------------------------

export declare class BaseAPI {
  constructor(authCore: AuthCore, options?: { fetchFn?: FetchFn });
  readonly baseURL: string;
  request(endpoint: string, options?: RequestInit): Promise<any>;
  get(endpoint: string, options?: RequestInit): Promise<any>;
  post(endpoint: string, data?: unknown, options?: RequestInit): Promise<any>;
  [member: string]: any;
}

export declare class MemoryAPI {
  constructor(baseAPI: BaseAPI);
  /** `options.signal` is the trailing form of the inline `signal`; the inline one wins when both are set. */
  create(params: MemoryCreateParams, options?: RequestSignalOptions): Promise<SaveReceipt>;
  search(query: string, params?: MemorySearchParams): Promise<any>;
  get(id: string): Promise<{ id: string; [key: string]: any }>;
  [method: string]: any;
}

/** Shape shared by the API classes that have no declaration of their own yet. */
declare class UntypedAPI {
  constructor(baseAPI: BaseAPI);
  [method: string]: any;
}
export declare class DecisionAPI extends UntypedAPI {}
export declare class GraphAPI extends UntypedAPI {}
export declare class TeamAPI extends UntypedAPI {}
export declare class WorkspaceAPI extends UntypedAPI {}
export declare class ProfileAPI extends UntypedAPI {}
export declare class SubscriptionAPI extends UntypedAPI {}
export declare class AuthAPI extends UntypedAPI {}
export declare class AgentAPI extends UntypedAPI {}
export declare class UsageAPI extends UntypedAPI {}
export declare class InsightsAPI extends UntypedAPI {}
export declare class OntologyAPI extends UntypedAPI {}

export declare class SmartMemoryClient {
  constructor(config: SmartMemoryClientConfig);
  memories: MemoryAPI;
  policy: PolicyClient;
  setWorkspaceId(workspaceId: string): void;
  getWorkspaceId(): string | null | undefined;
  [api: string]: any;
}

// ---- Errors, receipts, retry identity --------------------------------------------------------------------------

export declare class SubmitScopeChangedError extends APIError {
  constructor();
  code: string;
}
export declare class UnsupportedReceiptError extends APIError {
  constructor(message: string, code: string, options?: { run_id?: string | null; status_url?: string | null; field?: string | null; value?: unknown; raw?: unknown });
  code: string;
  run_id: string | null;
  status_url: string | null;
}
export declare class AdmissionConflictError extends APIError {
  constructor(message: string, code: string, options?: { status?: number; detail?: unknown; expectedRevision?: string | number | null; currentRevision?: string | number | null });
  code: string;
  expectedRevision: string | number | null;
  currentRevision: string | number | null;
}
export declare class StageChainError extends APIError {
  constructor(message: string, code: string, options?: { status?: number; detail?: unknown; run_id?: string | null; retryable?: boolean });
  code: string;
  run_id: string | null;
  retryable: boolean;
}
export declare const STAGE_CHAIN_CODES: readonly string[];

/** Decode a save, edit, stage or status response body into a receipt. Throws on an unreadable body. */
export declare function decodeReceipt(raw: Record<string, any>, options?: { legacyBridge?: boolean }): SaveReceipt;
/** Wait for a receipt's terminal fate. Resolves with `client_timed_out: true` on the deadline. */
export declare function awaitReceipt(
  api: BaseAPI,
  receipt: SaveReceipt,
  options?: { timeoutMs?: number; holdMs?: number; signal?: AbortSignal },
): Promise<SaveReceipt>;
/** A fresh `sm2_` + UUID v4 retry key. */
export declare function newIdempotencyKey(): string;

// Keeps the helper base class above out of the module's exports (a .d.ts exports every top-level declaration otherwise).
export {};
