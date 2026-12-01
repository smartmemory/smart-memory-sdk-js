// Hand-written types for the main entry `@smartmemory/sdk-js` (SDK-JS-NODE-CALLER-1). One declaration per value
// export of `src/index.js` (53 names); `tests/unit/typesExports.test.js` compares this list with what Node enumerates.
// The names shared with `./core` are re-exported from it. The main entry does not export BaseAPI, RefreshManager or SSOManager.

import type { BaseAPI } from './core.js';

export type {
  FetchFn, SmartMemoryClientConfig, RequestSignalOptions, PolicyEnforcementEvent, PolicyEnforcementEventResult, PolicyVerdict, PolicyVerdictSource,
  PolicyClient, MemoryCreateParams, MemorySearchParams,
} from './core.js';

export {
  SmartMemoryClient, AuthCore, TokenManager,
  MemoryAPI, DecisionAPI, GraphAPI, TeamAPI, WorkspaceAPI, ProfileAPI, SubscriptionAPI, AuthAPI, AgentAPI, UsageAPI,
  InsightsAPI, OntologyAPI,
  APIError, SubmitScopeChangedError, UnsupportedReceiptError, AdmissionConflictError, StageChainError, STAGE_CHAIN_CODES,
  SaveReceipt, decodeReceipt, awaitReceipt, newIdempotencyKey,
} from './core.js';

/** Shape shared by the API classes that have no declaration of their own yet. */
declare class UntypedAPI {
  constructor(baseAPI: BaseAPI);
  [method: string]: any;
}
export declare class OpinionAPI extends UntypedAPI {}
export declare class VectorAPI extends UntypedAPI {}
export declare class UpgradeNudgeAPI extends UntypedAPI {}
export declare class TokenUsageAPI extends UntypedAPI {}
export declare class TemporalAPI extends UntypedAPI {}
export declare class GovernanceAPI extends UntypedAPI {}
export declare class EvolutionAPI extends UntypedAPI {}
export declare class ReasoningAPI extends UntypedAPI {}
export declare class ReasoningTracesAPI extends UntypedAPI {}
export declare class AnalyticsAPI extends UntypedAPI {}
export declare class ValidationAPI extends UntypedAPI {}
export declare class PipelineAPI extends UntypedAPI {}
export declare class ArchiveAPI extends UntypedAPI {}
export declare class ZettelkastenAPI extends UntypedAPI {}
export declare class ProcedureMatchAPI extends UntypedAPI {}
export declare class ProcedureCandidateAPI extends UntypedAPI {}
export declare class LockAPI extends UntypedAPI {}
export declare class SequenceAPI extends UntypedAPI {}

import { APIError } from './core.js';
export declare class ConflictCheckUndecidedError extends APIError {
  constructor(message: string, detail?: unknown);
  [member: string]: any;
}
export declare class DecisionConflictError extends APIError {
  constructor(message: string, detail?: unknown);
  [member: string]: any;
}
export declare class DecisionHistoryProtectedError extends APIError {
  constructor(message: string, detail?: unknown);
  [member: string]: any;
}
export declare class VectorNotFoundError extends APIError {
  constructor(message: string, status?: number, detail?: unknown);
}
export declare class VectorUnsupportedError extends APIError {
  constructor(message: string, status?: number, detail?: unknown);
}
export declare class VectorSubstrateError extends APIError {
  constructor(message: string, status?: number, detail?: unknown);
}

/** Clerk appearance preset used by the dashboard sign-in. */
export declare const CLERK_APPEARANCE: Record<string, any>;
export declare function exchangeClerkSession(options: { apiBaseUrl: string; getToken: (...args: any[]) => Promise<string | null | undefined> }): Promise<any>;
export declare function getClerkTokenWithRetry(getToken: (...args: any[]) => Promise<string | null | undefined>, attempts?: number, delayMs?: number): Promise<string | null | undefined>;

/** Build the API base URL resolvers (`apiBaseUrl`, `deriveApiBaseUrl`, `setRuntimeApiBase`). */
export declare function createApiBaseUrl(options?: Record<string, any>): { apiBaseUrl: (...args: any[]) => string; deriveApiBaseUrl: (...args: any[]) => any; setRuntimeApiBase: (...args: any[]) => void };

// Keeps the helper base class above out of the module's exports (a .d.ts exports every top-level declaration otherwise).
export {};
