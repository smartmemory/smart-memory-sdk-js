// Hand-written types for the Node/server caller surface of @smartmemory/sdk-js (SDK-JS-NODE-CALLER-1).
// Covers SmartMemoryClient, PolicyAPI, MemoryAPI.create/search, APIError and fetchFn. Other APIs are typed as
// `any`-shaped members until they get their own declarations.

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
}

export interface PolicyEnforcementEvent {
  event_id: string;
  kind: string;
  [key: string]: unknown;
}

export interface PolicyEnforcementEventResult {
  event_id: string;
  item_id: string;
  created: boolean;
  edges: unknown[];
  [key: string]: unknown;
}

export declare class PolicyAPI {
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

/** A save receipt. Wire fields are read as sent (`run_id`, `status_url`, ...). */
export declare class SaveReceipt {
  readonly item_id: string | undefined;
  readonly document_id: string | undefined;
  readonly status: string | null | undefined;
  run_id?: string;
  status_url?: string;
  [key: string]: any;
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

export declare class MemoryAPI {
  create(params: MemoryCreateParams): Promise<SaveReceipt>;
  search(query: string, params?: MemorySearchParams): Promise<any>;
  get(id: string): Promise<{ id: string; [key: string]: any }>;
  [method: string]: any;
}

export declare class SmartMemoryClient {
  constructor(config: SmartMemoryClientConfig);
  memories: MemoryAPI;
  policy: PolicyAPI;
  setWorkspaceId(workspaceId: string): void;
  getWorkspaceId(): string | null | undefined;
  [api: string]: any;
}
