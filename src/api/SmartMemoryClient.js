import { AuthCore } from '../auth/AuthCore.js';
import { BaseAPI } from './BaseAPI.js';
import { MemoryAPI } from './MemoryAPI.js';
import { DecisionAPI } from './DecisionAPI.js';
import { OpinionAPI } from './OpinionAPI.js';
import { GraphAPI } from './GraphAPI.js';
import { TeamAPI } from './TeamAPI.js';
import { WorkspaceAPI } from './WorkspaceAPI.js';
import { ProfileAPI } from './ProfileAPI.js';
import { SubscriptionAPI } from './SubscriptionAPI.js';
import { AuthAPI } from './AuthAPI.js';
import { AgentAPI } from './AgentAPI.js';
import { UsageAPI } from './UsageAPI.js';
import { InsightsAPI } from './InsightsAPI.js';
import { TokenUsageAPI } from './TokenUsageAPI.js';
import { TemporalAPI } from './TemporalAPI.js';
import { GovernanceAPI } from './GovernanceAPI.js';
import { EvolutionAPI } from './EvolutionAPI.js';
import { ReasoningAPI } from './ReasoningAPI.js';
import { ApprovalRulesAPI } from './ApprovalRulesAPI.js';
import { ReasoningTracesAPI } from './ReasoningTracesAPI.js';
import { OntologyAPI } from './OntologyAPI.js';
import { AnalyticsAPI } from './AnalyticsAPI.js';
import { ValidationAPI } from './ValidationAPI.js';
import { PipelineAPI } from './PipelineAPI.js';
import { ArchiveAPI } from './ArchiveAPI.js';
import { ZettelkastenAPI } from './ZettelkastenAPI.js';
import { ProcedureMatchAPI } from './ProcedureMatchAPI.js';
import { ProcedureCandidateAPI } from './ProcedureCandidateAPI.js';
import { ProcedureDriftAPI } from './ProcedureDriftAPI.js';
import { SummaryAPI } from './SummaryAPI.js';
import { LockAPI } from './LockAPI.js';
import { WorkflowAPI } from './WorkflowAPI.js';
import { SequenceAPI } from './SequenceAPI.js';
import { RecallAPI } from './RecallAPI.js';
import { PolicyAPI } from './PolicyAPI.js';
import { VectorAPI } from './VectorAPI.js';
import { UpgradeNudgeAPI } from './UpgradeNudgeAPI.js';
import { AuditAPI } from './AuditAPI.js';
import { okfFilterQuery } from './okfFilters.js';

/**
 * Main entry point for SmartMemory SDK.
 * Aggregates auth + all domain APIs.
 */
export class SmartMemoryClient {
  /** @param {import('../../types/wire.js').SmartMemoryClientConfig} config */
  constructor(config) {
    this.auth = new AuthCore(config);
    this.connection = this.auth.connection;
    const baseAPI = new BaseAPI(this.auth, { fetchFn: config.fetchFn });
    this._api = baseAPI;

    this.memories = new MemoryAPI(baseAPI);
    this.audit = new AuditAPI(baseAPI);
    this.decisions = new DecisionAPI(baseAPI);
    this.opinions = new OpinionAPI(baseAPI);
    this.graph = new GraphAPI(baseAPI);
    this.teams = new TeamAPI(baseAPI);
    this.workspaces = new WorkspaceAPI(baseAPI);
    this.profiles = new ProfileAPI(baseAPI);
    this.subscriptions = new SubscriptionAPI(baseAPI);
    this.authAPI = new AuthAPI(baseAPI);
    this.agents = new AgentAPI(baseAPI);
    this.usage = new UsageAPI(baseAPI);
    this.insights = new InsightsAPI(baseAPI);
    this.tokenUsage = new TokenUsageAPI(baseAPI);
    this.temporal = new TemporalAPI(baseAPI);
    this.governance = new GovernanceAPI(baseAPI);
    this.evolution = new EvolutionAPI(baseAPI);
    this.reasoning = new ReasoningAPI(baseAPI);
    this.approvalRules = new ApprovalRulesAPI(baseAPI);
    this.reasoningTraces = new ReasoningTracesAPI(baseAPI);
    this.ontology = new OntologyAPI(baseAPI);
    this.analytics = new AnalyticsAPI(baseAPI);
    this.validation = new ValidationAPI(baseAPI);
    this.pipeline = new PipelineAPI(baseAPI);
    this.archive = new ArchiveAPI(baseAPI);
    this.zettelkasten = new ZettelkastenAPI(baseAPI);
    this.procedureMatches = new ProcedureMatchAPI(baseAPI);
    this.procedureCandidates = new ProcedureCandidateAPI(baseAPI);
    this.procedureDrift = new ProcedureDriftAPI(baseAPI);
    this.summaries = new SummaryAPI(baseAPI);
    this.locks = new LockAPI(baseAPI);
    this.workflows = new WorkflowAPI(baseAPI);
    this.sequences = new SequenceAPI(baseAPI);
    this.recall = new RecallAPI(baseAPI);
    this.policy = new PolicyAPI(baseAPI);
    this.vector = new VectorAPI(baseAPI);
    this.upgradeNudges = new UpgradeNudgeAPI(baseAPI);
  }

  /** @param {string | null | undefined} workspaceId Pass `null` to clear it. */
  setWorkspaceId(workspaceId) {
    this.auth.tokenManager.setWorkspaceId(workspaceId);
    this.auth.notifyListeners();
  }

  /** @returns {string | null} The active workspace of this client only (never shared with another client or tab). */
  getWorkspaceId() {
    return this.auth.tokenManager.getWorkspaceId();
  }

  /**
   * With `persistWorkspace: true`, make the workspace picked last active again after a reload, once this credential is
   * checked there (see `AuthCore.restoreWorkspacePreference`). Cookie sessions run it inside `bootstrapSession()`.
   * @returns {Promise<string | null>}
   */
  restoreWorkspacePreference() {
    return this.auth.restoreWorkspacePreference();
  }

  /** @param {string | null | undefined} teamId Alias of `setWorkspaceId`. */
  setTeamId(teamId) {
    return this.setWorkspaceId(teamId);
  }

  /** @returns {string | null} */
  getTeamId() {
    return this.getWorkspaceId();
  }

  /**
   * Export the current workspace as a gzipped OKF bundle.
   * Needs workspace admin or tenant admin: any other caller gets a 403.
   * @param {Object} [options]
   * @param {boolean} [options.vectors=true] Add each item's stored vector so an import with the same embedder skips
   *   re-embedding (BUG-OKF-IMPORT-SLOW-1); false gives a smaller file.
   * @param {import('./okfFilters.js').OkfFilters} [options.filters] Keep only what it names (EXPORT-IMPORT-FILTERS-1).
   *   Without it the file is the full copy. The file's index names what was left out and why.
   * @returns {Promise<ArrayBuffer>}
   */
  async exportOkf({ vectors, filters } = {}) {
    const query = okfFilterQuery(filters);
    if (vectors !== undefined) query.set('vectors', vectors ? 'true' : 'false');
    const qs = query.toString();
    return this._api.requestBinary(`/memory/okf/export${qs ? `?${qs}` : ''}`, { method: 'GET' });
  }

  /**
   * Import a gzipped OKF bundle into the current workspace.
   * @param {Blob | ArrayBuffer | Uint8Array} archive
   * The import merges into what is already in the workspace (BUG-EXPORT-CLEAR-IMPORT-DUPLICATE-DECISIONS-1):
   * `created` items were written, `merged` matched an existing item and were left as they are, `links_added` counts
   * links written, `replacements_restored` replaced decisions put back as replaced, `replacements_not_restored`
   * pairs it could not restore (named in `warnings`). `imported` = `created` + `merged`.
   * When the file carries vectors (BUG-OKF-IMPORT-SLOW-1), `vectors_in_file`, `vectors_reused`, `vectors_refused`
   * (reason to count) and `vectors_sampled` say how many were reused instead of embedded again.
   * @param {Object} [options]
   * @param {boolean} [options.background=false] Answer at once with `{ run_id, status, total, deadline_at }` (HTTP
   *   202) and write in the background; read progress and the result with `okfImportJob(run_id)`.
   * @param {boolean} [options.carryLoosenedSettings=false] Carry the file's settings that loosen (for example
   *   `review.supersession = retire`) into this workspace (IMPORT-CARRY-LOOSENED-SETTINGS-1). Honoured only for an API
   *   key with the `admin:settings` scope importing an export of its own account; otherwise each such setting is named
   *   in `settings.not_applied` with the reason, and `settings.carry_loosened` says whether it was honoured.
   * @param {boolean} [options.restoreDeleted=false] Bring back notes that were deleted in this workspace after the
   *   file was made (BUG-SERVICE-IMPORT-BRINGS-BACK-DELETED-1). Without it they stay out and `deleted_here` says so:
   *   `left_out` counts the deletions you may know of, `others_left_out` is true when somebody else deleted others.
   *   The server knows of deletions only on the Team and Enterprise plans, for a limited time.
   * @param {import('./okfFilters.js').OkfFilters} [options.filters] Take only what it names (EXPORT-IMPORT-FILTERS-1).
   *   Without it the whole file is taken. `filter.import` in the answer counts what was left out and why.
   * @returns {Promise<{ imported: number, failed: number, workspace_id: string, created: number, merged: number,
   *   links_added: number, replacements_restored: number, replacements_not_restored: number, warnings: string[],
   *   vectors_in_file?: number, vectors_reused?: number, vectors_refused?: Object<string, number>,
   *   vectors_sampled?: number, filter?: { import: Object | null, export: Object | null },
   *   deleted_here?: { left_out: number, others_left_out: boolean } } |
   *   { run_id: string, status: string, total: number, deadline_at: number }>}
   */
  async importOkf(archive, { background = false, carryLoosenedSettings = false, restoreDeleted = false, filters } = {}) {
    const query = okfFilterQuery(filters);
    const bundle = archive instanceof Blob
      ? archive
      : new Blob([archive], { type: 'application/gzip' });
    const formData = new FormData();
    formData.append('file', bundle, 'smartmemory-okf-import.tar.gz');
    if (background) query.set('background', 'true');
    if (carryLoosenedSettings) query.set('carry_loosened_settings', 'true');
    if (restoreDeleted) query.set('restore_deleted', 'true');
    const qs = query.toString();
    return this._api.postForm(`/memory/okf/import${qs ? `?${qs}` : ''}`, formData);
  }

  /**
   * Progress and result of a background import (BUG-OKF-IMPORT-SLOW-1).
   * `status` is `queued`, `running`, `completed`, `failed`, `abandoned` (the server lost the run: importing the same
   * file again finishes it) or `unknown_run_id`; `done` of `total` items are settled; `result` is the import's answer
   * once completed.
   * @param {string} runId
   * @returns {Promise<{ run_id: string, status: string, done?: number, total?: number, deadline_at?: number,
   *   error?: string, result?: Object }>}
   */
  async okfImportJob(runId) {
    return this._api.get(`/memory/okf/jobs/${encodeURIComponent(runId)}`);
  }
}
