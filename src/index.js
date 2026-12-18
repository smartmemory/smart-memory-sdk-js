// @smartmemory/sdk-js — main entry point

// Client
export { SmartMemoryClient } from './api/SmartMemoryClient.js';

// Auth
export { AuthCore } from './auth/AuthCore.js';
export { TokenManager } from './auth/TokenManager.js';
export { CLERK_APPEARANCE, exchangeClerkSession, getClerkTokenWithRetry } from './auth/clerkWeb.js';

// Domain APIs
export { MemoryAPI } from './api/MemoryAPI.js';
export { DecisionAPI } from './api/DecisionAPI.js';
export { OpinionAPI } from './api/OpinionAPI.js';
export { GraphAPI } from './api/GraphAPI.js';
export { VectorAPI } from './api/VectorAPI.js';
export { TeamAPI } from './api/TeamAPI.js';
export { WorkspaceAPI } from './api/WorkspaceAPI.js';
export { ProfileAPI } from './api/ProfileAPI.js';
export { SubscriptionAPI } from './api/SubscriptionAPI.js';
export { UpgradeNudgeAPI } from './api/UpgradeNudgeAPI.js';
export { AuthAPI } from './api/AuthAPI.js';
export { AgentAPI } from './api/AgentAPI.js';
export { UsageAPI } from './api/UsageAPI.js';
export { InsightsAPI } from './api/InsightsAPI.js';
export { TokenUsageAPI } from './api/TokenUsageAPI.js';
export { TemporalAPI } from './api/TemporalAPI.js';
export { GovernanceAPI } from './api/GovernanceAPI.js';
export { EvolutionAPI } from './api/EvolutionAPI.js';
export { ReasoningAPI } from './api/ReasoningAPI.js';
export { ApprovalRulesAPI } from './api/ApprovalRulesAPI.js';
export { ReasoningTracesAPI } from './api/ReasoningTracesAPI.js';
export { OntologyAPI } from './api/OntologyAPI.js';
export { AnalyticsAPI } from './api/AnalyticsAPI.js';
export { ValidationAPI } from './api/ValidationAPI.js';
export { PipelineAPI } from './api/PipelineAPI.js';
export { ArchiveAPI } from './api/ArchiveAPI.js';
export { ZettelkastenAPI } from './api/ZettelkastenAPI.js';
export { ProcedureMatchAPI } from './api/ProcedureMatchAPI.js';
export { ProcedureCandidateAPI } from './api/ProcedureCandidateAPI.js';
export { LockAPI } from './api/LockAPI.js';
export { SequenceAPI } from './api/SequenceAPI.js';

// Errors
export { APIError, ConflictCheckUndecidedError, DecisionConflictError, DecisionHistoryProtectedError, ReviewSettingUnavailableError } from './errors/APIError.js';
export { isHeldForReview } from './api/heldForReview.js';
export { SubmitScopeChangedError, UnsupportedReceiptError, AdmissionConflictError, StageChainError, STAGE_CHAIN_CODES } from './errors/ReceiptErrors.js';

// 2.0 save receipt, await and retry identity (REL-CALLERS-JSSDK-1)
export { SaveReceipt, decodeReceipt } from './api/receipt.js';
export { awaitReceipt } from './api/awaitReceipt.js';
export { newIdempotencyKey } from './api/submit.js';
export { VectorNotFoundError, VectorUnsupportedError, VectorSubstrateError } from './errors/VectorErrors.js';

// API base URL resolution (DRY-FRONTEND-1)
export { createApiBaseUrl } from './apiBaseUrl.js';
