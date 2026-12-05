export class AuthAPI {
  constructor(baseAPI) {
    this.api = baseAPI;
  }

  /**
   * Current session identity (`GET /auth/me`), passed through unchanged.
   *
   * @returns {Promise<{
   *   id: string,
   *   email: string,
   *   full_name: string | null,
   *   tenant_id: string,
   *   tenant_name?: string | null,
   *   tenant_role: 'owner' | 'admin' | 'member' | null,
   *   subscription_tier: string,
   *   default_workspace_id: string | null,
   *   active_workspace_id: string | null
   * }>} `tenant_name` is the display name of the active tenant (`tenant_id`), `null` when the
   *   tenant is unnamed, and absent when the server predates the field.
   */
  async getCurrentUser() {
    return this.api.get('/auth/me');
  }

  /**
   * Create an API key (`POST /memory/api-keys`). The secret is in the answer once and never again.
   *
   * @param {string} name
   * @param {string[]} scopes
   * @param {number | null} [expiresInDays]
   * @param {{ workspaceId?: string | null }} [options] `workspaceId` binds the key to that workspace: it acts
   *   only there. Leave it out for a key that acts in every workspace its owner reaches. Old calls are unchanged.
   */
  async createAPIKey(name, scopes, expiresInDays = null, { workspaceId = null } = {}) {
    const body = {
      name,
      scopes,
      expires_in_days: expiresInDays
    };
    if (workspaceId) {
      body.workspace_id = workspaceId;
    }
    return this.api.post('/memory/api-keys', body);
  }

  /**
   * List the caller's own API keys (`GET /memory/api-keys`), never the secrets.
   *
   * @returns {Promise<Array<{
   *   id: string,
   *   key_id: string,
   *   name: string,
   *   key_prefix: string,
   *   scopes: string[],
   *   last_used_at: string | null,
   *   expires_at: string | null,
   *   created_at: string,
   *   is_active: boolean,
   *   workspace_id: string | null
   * }>>} `workspace_id` is the bound workspace, `null` when the key is not bound, and absent when the
   *   server predates the field.
   */
  async listAPIKeys() {
    return this.api.get('/memory/api-keys');
  }

  async revokeAPIKey(keyId) {
    return this.api.delete(`/memory/api-keys/${keyId}`);
  }
}
