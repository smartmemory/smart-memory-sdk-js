const LIFECYCLE_CAPABILITY = 'lifecycle.v1';
const LIFECYCLE_UNSUPPORTED = () => ({ supported: false });
const SUPERSESSION_POLICIES = ['retire', 'propose', null];
const REVIEW_APPROVALS = ['person_only', 'person_or_key', 'anyone', null];

export class WorkspaceAPI {
  constructor(baseAPI) {
    this.api = baseAPI;
  }

  /**
   * List the workspaces visible in the active tenant. `includeHidden: true` adds the hidden workspaces still inside
   * their restore window that the caller may restore (`?include=hidden`). The response carries `capabilities`
   * (`["lifecycle.v1"]` when the API serves the lifecycle routes); every list response refreshes the lifecycle
   * capability this instance remembers (see `_lifecycleSupported`).
   */
  async list({ includeHidden = false } = {}) {
    const result = await this.api.get(
      includeHidden ? '/memory/workspaces?include=hidden' : '/memory/workspaces'
    );
    this._lifecycle = Array.isArray(result?.capabilities) && result.capabilities.includes(LIFECYCLE_CAPABILITY);
    return result;
  }

  /**
   * Whether the API serves the lifecycle routes. Answered from the last list response of this instance; when none
   * has been fetched yet, fetches the list once (one GET) and remembers the answer. The answer lives for the life
   * of the instance and is refreshed by every `list()`. A failed capability fetch is not cached and rejects.
   * @private
   */
  async _lifecycleSupported() {
    if (this._lifecycle === undefined) {
      this._lifecycleProbe ??= this.list().finally(() => { this._lifecycleProbe = null; });
      await this._lifecycleProbe;
    }
    return this._lifecycle === true;
  }

  /**
   * Lifecycle methods below resolve to `{ supported: false }` and issue no request when the API does not advertise
   * `lifecycle.v1`. Otherwise they resolve to the route's body and reject with an `APIError` on 403 (neutral: not
   * permitted, missing or another tenant's), 404, 409 (refused from this state, or a lost race) and 503.
   */
  async get(workspaceId) {
    if (!(await this._lifecycleSupported())) return LIFECYCLE_UNSUPPORTED();
    return this.api.get(`/memory/workspaces/${encodeURIComponent(workspaceId)}`);
  }

  /** Rename and/or change the description; only the fields passed are sent. Neither passed rejects with a TypeError, no request. */
  async update(workspaceId, { name, description } = {}) {
    const body = {};
    if (name !== undefined) body.name = name;
    if (description !== undefined) body.description = description;
    if (Object.keys(body).length === 0) {
      throw new TypeError('workspaces.update needs name and/or description');
    }
    if (!(await this._lifecycleSupported())) return LIFECYCLE_UNSUPPORTED();
    return this.api.patch(`/memory/workspaces/${encodeURIComponent(workspaceId)}`, body);
  }

  /**
   * Hide a workspace. Resolves to `{ workspace_id, state: 'hidden', restore_until }` (202).
   * A team admin can restore it until `restore_until` (30 days). After that its content is erased for good.
   * Its billing records (credit ledger and usage-limit counters) are kept 7 years for accounting, marked deleted and never shown.
   */
  async delete(workspaceId) {
    if (!(await this._lifecycleSupported())) return LIFECYCLE_UNSUPPORTED();
    return this.api.delete(`/memory/workspaces/${encodeURIComponent(workspaceId)}`);
  }

  /** Restore a hidden workspace inside its restore window. Resolves to the workspace detail (200). */
  async restore(workspaceId) {
    if (!(await this._lifecycleSupported())) return LIFECYCLE_UNSUPPORTED();
    return this.api.post(`/memory/workspaces/${encodeURIComponent(workspaceId)}/restore`);
  }

  /**
   * Create a workspace. With `teamId` it is shared with that Team (tenant administrators only). Without it, it is the
   * caller's own private workspace with no Team, which nobody else can see (WS-POLICY-10 B): any member may create one
   * with a signed-in session or their own unbound key; agent and workspace-bound keys get a 403. `team_id` is then left
   * out of the body. The new workspace is not made the session default.
   */
  async create({ name, teamId, description = null }) {
    const body = { name, description };
    if (teamId !== undefined && teamId !== null) body.team_id = teamId;
    return this.api.post('/memory/workspaces', body);
  }

  async share(workspaceId, { teamId, permission }) {
    return this.api.post(`/memory/workspaces/${encodeURIComponent(workspaceId)}/share`, {
      team_id: teamId,
      permission
    });
  }

  async revoke(workspaceId, teamId) {
    return this.api.delete(
      `/memory/workspaces/${encodeURIComponent(workspaceId)}/share/${encodeURIComponent(teamId)}`
    );
  }

  /**
   * Who can use this workspace (SVC-WORKSPACE-ACCESS-1). Resolves to
   * `{ workspace_id, teams: [{ team_id, name, permission, team_exists }], users: [{ user_id, permission }] }`.
   * A grant whose team was deleted stays listed with `team_exists: false` and `name: null`, so the UI can offer
   * a reassign. Readable by whoever may share or revoke on the workspace (an organization admin or a workspace
   * admin). Rejects with 403 for anyone else in the organization and 404 for an unknown or another organization's
   * workspace id.
   */
  async getAccess(workspaceId) {
    return this.api.get(`/memory/workspaces/${encodeURIComponent(workspaceId)}/access`);
  }

  /**
   * Read who can open a workspace and why (WEB-MGMT-ACCESS-REASONS-1, contract `WorkspacePeople` in
   * smart-memory-docs `docs/features/WEB-MEMBERSHIP-UX-1/workspace-people-contract.json`).
   * Returns `{ workspace_id, names_visibility, names_setting, access_reason, teams, people, people_count,
   * withheld_people_count }`. Names only, never emails. `people` and `teams` hold only what the caller may see:
   * anyone else with access is a number in `withheld_people_count` (part of `people_count`), never a row or an id.
   * `names_setting: 'unreadable'` means the company setting could not be read and the answer was narrowed to the
   * caller's own teams. Rejects with 404 for an unknown, hidden, another
   * organization's or a no-access workspace id (all look the same).
   */
  async getPeople(workspaceId) {
    return this.api.get(`/memory/workspaces/${encodeURIComponent(workspaceId)}/people`);
  }

  async listTeamWorkspaces(teamId) {
    return this.api.get(`/memory/teams/${encodeURIComponent(teamId)}/workspaces`);
  }

  /**
   * Read the workspace's supersession policy (`review.supersession` on the workspace settings route, WS-MGMT-16).
   * `retire` lets a newer fact retire the older one at once; `propose` files a conflict review instead.
   * Returns `{ workspaceId, policy, source, stated, version }`; pass `version` as `ifMatch` to `setSupersessionPolicy`.
   */
  async getSupersessionPolicy(workspaceId) {
    return supersessionView(workspaceId, await this.getWorkspaceSettings(workspaceId));
  }

  /**
   * Set the supersession policy: `'retire'`, `'propose'`, or `null` to inherit. Setting `propose` needs the
   * edit grant (a viewer gets 403). Setting `'retire'`, or `null` when the inherited value is retire, turns the review
   * hold off and needs a workspace owner or admin (an editor gets 403 `privacy_loosen_admin_required`). An API key or
   * agent may only tighten. `ifMatch` sends `If-Match` (a stale version is a 409).
   */
  async setSupersessionPolicy(workspaceId, policy, { ifMatch } = {}) {
    if (!SUPERSESSION_POLICIES.includes(policy)) {
      throw new TypeError("policy must be 'retire', 'propose' or null");
    }
    const settings = await this.updateWorkspaceSettings(workspaceId, { review: { supersession: policy } }, { ifMatch });
    return supersessionView(workspaceId, settings);
  }

  /**
   * Who may settle (approve) reviews in the workspace (`review.approval`, OUTREACH-MARIUS-HITL-SURFACE-1 part 7).
   * `person_or_key` is the default (part 8): a signed-in person or an API key, never an agent or a hosted connector
   * session. `person_only` keeps keys out. `anyone` lets any caller with write access settle. Returns `{ workspaceId, policy, source, stated, version }`.
   */
  async getReviewApproval(workspaceId) {
    return supersessionView(workspaceId, await this.getWorkspaceSettings(workspaceId), 'approval');
  }

  /**
   * Set who may settle reviews: `'person_only'`, `'person_or_key'`, `'anyone'`, or `null` to inherit (the default,
   * `person_or_key`). Anyone but a signed-in person (an API key, an agent, a hosted connector session) may only
   * tighten (set `person_only`); a loosening call rejects with 403 `settings_loosen_refused`. A signed-in person
   * loosens only with the workspace admin grant (403 `privacy_loosen_admin_required` otherwise). `ifMatch` sends `If-Match`.
   */
  async setReviewApproval(workspaceId, approval, { ifMatch } = {}) {
    if (!REVIEW_APPROVALS.includes(approval)) {
      throw new TypeError("approval must be 'person_only', 'person_or_key', 'anyone' or null");
    }
    const settings = await this.updateWorkspaceSettings(workspaceId, { review: { approval } }, { ifMatch });
    return supersessionView(workspaceId, settings, 'approval');
  }

  /**
   * The workspace's layered settings record (WS-MGMT-16, contract `modules.settings`). Resolves to
   * `{ scope, scope_id, version, stated, effective, source, inherited, read_only }`: per knob, `stated` is this
   * workspace's override (`null` = inherit), `effective` the value in force, `source` `workspace`, `tenant` or
   * `default`, and `inherited` the value with nothing stated here, which is where a reset lands
   * (WEB-MGMT-COMPANY-DEFAULTS-1).
   * Rejects with 403 (neutral `forbidden`) or 503 (store unavailable).
   */
  async getWorkspaceSettings(workspaceId) {
    return this.api.get(`/memory/workspaces/${encodeURIComponent(workspaceId)}/settings`);
  }

  /**
   * Merge-patch the workspace's overrides. `patch` is `{ block: { knob: value | null } }`; `null` restores
   * inheritance. `ifMatch` sends `If-Match` (a stale version is a 409 `settings_version_conflict`). Rejects with 403
   * (`settings_loosen_refused`, `forbidden`), 409 or 503.
   */
  async updateWorkspaceSettings(workspaceId, patch, { ifMatch } = {}) {
    return this.api.patch(
      `/memory/workspaces/${encodeURIComponent(workspaceId)}/settings`,
      { stated: patch },
      ifMatchOptions(ifMatch)
    );
  }

  /**
   * The caller tenant's settings defaults. Same record shape as `getWorkspaceSettings`, without `inherited`. A company
   * admin can change them (`read_only.editable: true`); a member's own signed-in session reads them read only, with the
   * company-only knobs left out (WEB-MGMT-COMPANY-DEFAULTS-1).
   */
  async getTenantSettings() {
    return this.api.get('/memory/tenant/settings');
  }

  /**
   * Before removing someone: per current member, how many private workspaces would pass to the company admins
   * (`GET /memory/tenant/private-workspace-handover`, signed-in company admin, names only). Resolves to
   * `{ people: [{ user_id, display_name, private_workspaces }], total }`. Rejects with 403 or 503
   * `private_handover_count_unavailable` (WEB-MGMT-COMPANY-DEFAULTS-1).
   */
  async getPrivateWorkspaceHandover() {
    return this.api.get('/memory/tenant/private-workspace-handover');
  }

  /** Merge-patch the tenant defaults (tenant admin); same `patch` and `ifMatch` rules as `updateWorkspaceSettings`. */
  async updateTenantSettings(patch, { ifMatch } = {}) {
    return this.api.patch('/memory/tenant/settings', { stated: patch }, ifMatchOptions(ifMatch));
  }

  // WS-ROUTING-4 (kept from main 661c665 by REL-2-0-MAIN-MERGE-1): the 2.0 service serves PUT/DELETE /memory/routing/session.
  /**
   * Select a workspace for one client (and context) (WS-ROUTING-4, `PUT /memory/routing/session`). A write that
   * names no workspace and sends `X-SM-Client: <clientKey>` (and `X-SM-Context` for a context pick) lands there until
   * the pick goes idle (service default 24 h). Resolves to the record: `{ workspace_id, client_key_digest,
   * context_key_digest, set_at, set_via, expires_at, client_key, context_key, workspace_name }`. The service answers
   * 403 for a workspace the caller cannot use (same whether or not it exists), 409 for a workspace-bound API key and
   * 422 for a key outside the contract grammar.
   */
  async setSessionWorkspace(workspaceId, { clientKey, contextKey = null }) {
    const body = { workspace_id: workspaceId, client_key: clientKey };
    if (contextKey !== null && contextKey !== undefined) body.context_key = contextKey;
    return this.api.put('/memory/routing/session', body);
  }

  /**
   * Clear the caller's own pick for one client (and context) (`DELETE /memory/routing/session`). Resolves to
   * `{ deleted, client_key, context_key }`; clearing nothing is not an error.
   */
  async clearSessionWorkspace({ clientKey, contextKey = null }) {
    const params = new URLSearchParams({ client_key: clientKey });
    if (contextKey !== null && contextKey !== undefined) params.set('context_key', contextKey);
    return this.api.delete(`/memory/routing/session?${params.toString()}`);
  }
}

function ifMatchOptions(ifMatch) {
  return ifMatch === undefined || ifMatch === null ? {} : { headers: { 'If-Match': String(ifMatch) } };
}

function supersessionView(workspaceId, settings, knob = 'supersession') {
  return {
    workspaceId: settings?.scope_id ?? workspaceId,
    policy: settings?.effective?.review?.[knob] ?? null,
    source: settings?.source?.review?.[knob] ?? null,
    stated: settings?.stated?.review?.[knob] ?? null,
    version: settings?.version ?? null
  };
}
