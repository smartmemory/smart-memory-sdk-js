/**
 * Ontology API - Registry management, inference, enrichment, grounding, templates, patterns.
 *
 * Covers all endpoints from ontology.py, ontology_layers.py, ontology_update.py, and ontology_curate.py:
 *   POST /memory/ontology/inference/run
 *   GET  /memory/ontology/registries
 *   POST /memory/ontology/registries
 *   GET  /memory/ontology/registry/{id}/snapshot
 *   POST /memory/ontology/registry/{id}/apply
 *   GET  /memory/ontology/registry/{id}/snapshots
 *   GET  /memory/ontology/registry/{id}/changelog
 *   POST /memory/ontology/registry/{id}/rollback
 *   GET  /memory/ontology/registry/{id}/export
 *   POST /memory/ontology/registry/{id}/import
 *   GET  /memory/ontology/enrichment/providers
 *   POST /memory/ontology/enrichment/run
 *   POST /memory/ontology/grounding/run
 *   GET  /memory/ontology/templates
 *   GET  /memory/ontology/templates/{template_id}
 *   POST /memory/ontology/templates/clone
 *   POST /memory/ontology/templates
 *   DELETE /memory/ontology/templates/{template_id}
 *   GET  /memory/ontology/patterns
 *   POST /memory/ontology/patterns
 *   DELETE /memory/ontology/patterns/{pattern_name}
 *   GET  /memory/ontology/status
 *   POST /memory/ontology/import
 *   GET  /memory/ontology/export
 *   --- Layer endpoints (ontology_layers.py) ---
 *   POST /memory/ontology/registry/{id}/subscribe
 *   DELETE /memory/ontology/registry/{id}/subscribe
 *   PUT  /memory/ontology/registry/{id}/subscribe/pin
 *   DELETE /memory/ontology/registry/{id}/subscribe/pin
 *   GET  /memory/ontology/registry/{id}/layers
 *   GET  /memory/ontology/registry/{id}/layer-diff
 *   POST /memory/ontology/registry/{id}/subscribe/hidden
 *   DELETE /memory/ontology/registry/{id}/subscribe/hidden/{type_name}
 *   --- Ontology update endpoints (ontology_update.py) ---
 *   GET  /memory/ontology/updates/config
 *   PUT  /memory/ontology/updates/config
 *   POST /memory/ontology/updates/trigger
 *   GET  /memory/ontology/updates/status
 *   GET  /memory/ontology/updates/history
 *   GET  /memory/ontology/updates/stats
 *   --- ONTO-CRUD-1 read / audit / migration surface (ontology_crud.py) ---
 *   GET  /memory/ontology/types
 *   GET  /memory/ontology/types/{type_id}
 *   GET  /memory/ontology/types/{type_id}/audit
 *   GET  /memory/ontology/relations
 *   GET  /memory/ontology/relations/{relation_id}
 *   GET  /memory/ontology/relations/{relation_id}/audit
 *   GET  /memory/ontology/audit
 *   GET  /memory/ontology/packs/{pack_id}/audit
 *   POST /memory/ontology/types/{from_id}/migrate-to/{to_id}
 *   --- ONTO-HITL-CURATE-1 curation queue surface (ontology_curate.py) ---
 *   GET  /memory/ontology/queue
 *   POST /memory/ontology/queue/{id}/approve
 *   POST /memory/ontology/queue/{id}/reject
 *   POST /memory/ontology/queue/{id}/merge
 *   POST /memory/ontology/queue/{id}/edit-promote
 *   POST /memory/ontology/queue/{id}/assign
 *   POST /memory/ontology/queue/bulk
 *   --- ONTO-PACKS-INSTALL-1 (ontology_packs.py, packs_install switch) ---
 *   POST /memory/ontology/packs/install
 *   GET  /memory/ontology/packs
 */
export class OntologyAPI {
  constructor(baseAPI) {
    this.api = baseAPI;
  }

  // === INFERENCE ===

  /**
   * Run ontology inference over provided raw text chunks.
   * @param {Object} params
   * @param {string} [params.registryId='default']
   * @param {Array<{docId: string, text: string}>} params.rawChunks
   * @param {Object} [params.params={}]
   */
  async runInference({ registryId = 'default', rawChunks, params = {} }) {
    return this.api.post('/memory/ontology/inference/run', {
      registry_id: registryId,
      raw_chunks: rawChunks.map(c => ({ doc_id: c.docId, text: c.text })),
      params
    });
  }

  // === REGISTRY MANAGEMENT ===

  /**
   * List all ontology registries.
   */
  async listRegistries() {
    return this.api.get('/memory/ontology/registries');
  }

  /**
   * Create a new ontology registry.
   * @param {Object} params
   * @param {string} params.name
   * @param {string} [params.description='']
   * @param {string} [params.domain='general']
   */
  async createRegistry({ name, description = '', domain = 'general' }) {
    return this.api.post('/memory/ontology/registries', {
      name,
      description,
      domain
    });
  }

  /**
   * Get a snapshot of a registry (current or specific version).
   * @param {string} registryId
   * @param {string|null} [version]
   */
  async getSnapshot(registryId, version = null) {
    let url = `/memory/ontology/registry/${registryId}/snapshot`;
    if (version) url += `?version=${encodeURIComponent(version)}`;
    return this.api.get(url);
  }

  /**
   * Apply a changeset to create a new version of the registry.
   * @param {string} registryId
   * @param {Object} params
   * @param {string} [params.baseVersion='']
   * @param {Object} params.changeset - OntologyIR changeset
   * @param {string} [params.message='']
   */
  async applyChangeset(registryId, { baseVersion = '', changeset, message = '' }) {
    return this.api.post(`/memory/ontology/registry/${registryId}/apply`, {
      base_version: baseVersion,
      changeset,
      message
    });
  }

  /**
   * List snapshots for a registry.
   * @param {string} registryId
   * @param {number} [limit=50]
   */
  async listSnapshots(registryId, limit = 50) {
    return this.api.get(`/memory/ontology/registry/${registryId}/snapshots?limit=${limit}`);
  }

  /**
   * Get change history for a registry.
   * @param {string} registryId
   * @param {number} [limit=50]
   */
  async getChangelog(registryId, limit = 50) {
    return this.api.get(`/memory/ontology/registry/${registryId}/changelog?limit=${limit}`);
  }

  /**
   * Rollback registry to a previous version.
   * @param {string} registryId
   * @param {Object} params
   * @param {string} [params.targetVersion='']
   * @param {string} [params.message='']
   */
  async rollbackRegistry(registryId, { targetVersion = '', message = '' }) {
    return this.api.post(`/memory/ontology/registry/${registryId}/rollback`, {
      target_version: targetVersion,
      message
    });
  }

  /**
   * Export a registry snapshot.
   * @param {string} registryId
   * @param {string|null} [version]
   */
  async exportRegistry(registryId, version = null) {
    let url = `/memory/ontology/registry/${registryId}/export`;
    if (version) url += `?version=${encodeURIComponent(version)}`;
    return this.api.get(url);
  }

  /**
   * Import data into a registry.
   * @param {string} registryId
   * @param {Object} params
   * @param {Object} params.data - Complete ontology data to import
   * @param {string} [params.message='']
   */
  async importRegistry(registryId, { data, message = '' }) {
    return this.api.post(`/memory/ontology/registry/${registryId}/import`, {
      data,
      message
    });
  }

  // === ENRICHMENT & GROUNDING ===

  /**
   * List available enrichment providers.
   */
  async listEnrichmentProviders() {
    return this.api.get('/memory/ontology/enrichment/providers');
  }

  /**
   * Run enrichment operation using specified provider.
   * @param {Object} params
   * @param {string} [params.provider='wikipedia']
   * @param {string[]} params.entities
   */
  async runEnrichment({ provider = 'wikipedia', entities }) {
    return this.api.post('/memory/ontology/enrichment/run', {
      provider,
      entities
    });
  }

  /**
   * Run grounding operation using specified grounder.
   * @param {Object} params
   * @param {string} [params.grounder='wikipedia']
   * @param {string} params.itemId
   * @param {string[]} params.candidates
   */
  async runGrounding({ grounder = 'wikipedia', itemId, candidates }) {
    return this.api.post('/memory/ontology/grounding/run', {
      grounder,
      item_id: itemId,
      candidates
    });
  }

  // === TEMPLATES ===

  /**
   * List all available ontology templates.
   */
  async listTemplates() {
    return this.api.get('/memory/ontology/templates');
  }

  /**
   * Preview template details.
   * @param {string} templateId
   */
  async getTemplate(templateId) {
    return this.api.get(`/memory/ontology/templates/${templateId}`);
  }

  /**
   * Clone a template into the workspace as an independent ontology.
   * @param {Object} params
   * @param {string} params.templateId
   * @param {string} params.targetName
   */
  async cloneTemplate({ templateId, targetName }) {
    return this.api.post('/memory/ontology/templates/clone', {
      template_id: templateId,
      target_name: targetName
    });
  }

  /**
   * Save an existing ontology registry as a custom template.
   * @param {Object} params
   * @param {string} params.registryId
   * @param {string} params.name
   * @param {string} [params.description='']
   */
  async saveAsTemplate({ registryId, name, description = '' }) {
    return this.api.post('/memory/ontology/templates', {
      registry_id: registryId,
      name,
      description
    });
  }

  /**
   * Delete a custom template.
   * @param {string} templateId
   */
  async deleteTemplate(templateId) {
    return this.api.delete(`/memory/ontology/templates/${templateId}`);
  }

  // === PATTERNS ===

  /**
   * List entity patterns with stats for the current workspace.
   */
  async listPatterns() {
    return this.api.get('/memory/ontology/patterns');
  }

  /**
   * Manually add an entity pattern.
   * @param {Object} params
   * @param {string} params.name
   * @param {string} params.entityType
   * @param {number} [params.confidence=0.9]
   * @param {boolean} [params.isGlobal=false]
   */
  async createPattern({ name, entityType, confidence = 0.9, isGlobal = false }) {
    return this.api.post('/memory/ontology/patterns', {
      name,
      entity_type: entityType,
      confidence,
      is_global: isGlobal
    });
  }

  /**
   * Delete an entity pattern by name.
   * @param {string} patternName
   * @param {string} entityType
   */
  async deletePattern(patternName, entityType) {
    return this.api.delete(`/memory/ontology/patterns/${patternName}?entity_type=${encodeURIComponent(entityType)}`);
  }

  // === STATUS & IMPORT/EXPORT ===

  /**
   * Get ontology convergence metrics.
   */
  async getStatus() {
    return this.api.get('/memory/ontology/status');
  }

  /**
   * Import OntologyIR data to seed or migrate the ontology.
   * @param {Object} data
   */
  async importOntology(data) {
    return this.api.post('/memory/ontology/import', { data });
  }

  /**
   * Export the full ontology as a portable dict.
   */
  async exportOntology() {
    return this.api.get('/memory/ontology/export');
  }

  // === LAYER ENDPOINTS (ontology_layers.py) ===

  /**
   * Subscribe an overlay ontology to a base ontology.
   * @param {string} registryId
   * @param {Object} params
   * @param {string} params.baseRegistryId
   * @param {string} [params.pinnedVersion]
   */
  async subscribe(registryId, { baseRegistryId, pinnedVersion = null }) {
    return this.api.post(`/memory/ontology/registry/${registryId}/subscribe`, {
      base_registry_id: baseRegistryId,
      pinned_version: pinnedVersion
    });
  }

  /**
   * Detach from base - flatten visible base types into overlay.
   * @param {string} registryId
   */
  async unsubscribe(registryId) {
    return this.api.delete(`/memory/ontology/registry/${registryId}/subscribe`);
  }

  /**
   * Pin subscription to a specific base version.
   * @param {string} registryId
   * @param {string} version
   */
  async pinVersion(registryId, version) {
    return this.api.put(`/memory/ontology/registry/${registryId}/subscribe/pin`, {
      version
    });
  }

  /**
   * Unpin - follow latest base version.
   * @param {string} registryId
   */
  async unpinVersion(registryId) {
    return this.api.delete(`/memory/ontology/registry/${registryId}/subscribe/pin`);
  }

  /**
   * Get provenance map and layer counts for an ontology.
   * @param {string} registryId
   */
  async getLayers(registryId) {
    return this.api.get(`/memory/ontology/registry/${registryId}/layers`);
  }

  /**
   * Compute diff between base and overlay layers.
   * @param {string} registryId
   */
  async getLayerDiff(registryId) {
    return this.api.get(`/memory/ontology/registry/${registryId}/layer-diff`);
  }

  /**
   * Hide a base entity type from the merged view.
   * @param {string} registryId
   * @param {string} typeName
   */
  async hideType(registryId, typeName) {
    return this.api.post(`/memory/ontology/registry/${registryId}/subscribe/hidden`, {
      type_name: typeName
    });
  }

  /**
   * Unhide a previously hidden base entity type.
   * @param {string} registryId
   * @param {string} typeName
   */
  async unhideType(registryId, typeName) {
    return this.api.delete(`/memory/ontology/registry/${registryId}/subscribe/hidden/${typeName}`);
  }

  // === ONTOLOGY UPDATE (ontology_update.py) ===

  /**
   * Get the ontology update configuration for this workspace.
   */
  async getUpdateConfig() {
    return this.api.get('/memory/ontology/updates/config');
  }

  /**
   * Update the ontology update configuration.
   * @param {Object} updates
   * @param {boolean} [updates.enabled]
   * @param {string} [updates.schedule] - hourly|daily|manual
   * @param {number} [updates.batchSize]
   * @param {string} [updates.model]
   */
  async updateConfig(updates) {
    const body = {};
    if (updates.enabled !== undefined) body.enabled = updates.enabled;
    if (updates.schedule !== undefined) body.schedule = updates.schedule;
    if (updates.batchSize !== undefined) body.batch_size = updates.batchSize;
    if (updates.model !== undefined) body.model = updates.model;
    return this.api.patch('/memory/ontology/updates/config', body);
  }

  /**
   * Trigger a batch ontology update run.
   * @param {Object} [options]
   * @param {number} [options.batchSize]
   */
  async triggerUpdate({ batchSize = null } = {}) {
    const body = {};
    if (batchSize !== null) body.batch_size = batchSize;
    return this.api.post('/memory/ontology/updates/trigger', body);
  }

  /**
   * Get the status of the latest batch run.
   */
  async getUpdateStatus() {
    return this.api.get('/memory/ontology/updates/status');
  }

  /**
   * Get paginated history of batch runs.
   * @param {Object} [options]
   * @param {number} [options.page=1]
   * @param {number} [options.pageSize=10]
   */
  async getUpdateHistory({ page = 1, pageSize = 10 } = {}) {
    return this.api.get(`/memory/ontology/updates/history?page=${page}&page_size=${pageSize}`);
  }

  /**
   * Get ontology update statistics for this workspace.
   * @param {Object} [options]
   * @param {boolean} [options.history=false]
   */
  async getUpdateStats({ history = false } = {}) {
    return this.api.get(`/memory/ontology/updates/stats?history=${history}`);
  }

  // --- HITL queue consumer (ONTO-HITL-CONSUMER-1) ---------------------------

  /**
   * List ontology HITL queue items for the caller's workspace.
   * @param {Object} [options]
   * @param {('open'|'resolved')} [options.status='open']
   * @param {string} [options.kind] missing_in_graph | missing_in_registry | name_conflict_unresolvable
   * @param {number} [options.limit=50]
   */
  async listHitl({ status = 'open', kind = null, limit = 50 } = {}) {
    const params = new URLSearchParams({ status, limit: String(limit) });
    if (kind) params.set('kind', kind);
    return this.api.get(`/memory/ontology/hitl?${params.toString()}`);
  }

  /**
   * Resolve one ontology HITL queue item (open -> resolved).
   * @param {string} itemId
   * @param {Object} body
   * @param {('accepted'|'dismissed'|'deferred')} body.action
   * @param {string} [body.note]
   */
  async resolveHitl(itemId, { action, note = null }) {
    return this.api.post(`/memory/ontology/hitl/${itemId}/resolve`, { action, note });
  }

  // --- ONTO-PACKS-INSTALL-1 domain pack install --------------------------------
  // Both routes exist only while the service's `packs_install` switch is on (default off, 404 otherwise).
  // Contract: smart-memory-docs/docs/features/ONTO-PACKS-INSTALL-1/install-contract.json

  /**
   * Install one domain pack into the current workspace. Admins of the workspace only, for install and preview alike;
   * an edit grant is never enough. Two 403 answers; neither changes pack state or adds a `pack_installed` event:
   *  - a caller with view only is refused early by the workspace permission check: `detail` is the plain string
   *    'Access denied: insufficient workspace permissions' (header `X-SM-Scope-Error: insufficient_team_permissions`);
   *    this is before the audited write door, so no workspace attempt is recorded;
   *  - a caller with edit but no admin reaches the installer: `detail` is `{code: 'not_admin', reasons}`; where
   *    workspace auditing applies, that denied install (not a preview) is recorded as a workspace attempt.
   * A repeated install likewise adds no `pack_installed` but is recorded as an attempt; a preview, refused or
   * repeated, writes neither a pack record nor an attempt record.
   * `expectedPackId` and `expectedPackVersion` go together; the service refuses a half pair (400 `partial_expected`).
   * Installer refusals reject with an APIError whose body is `{detail: {code, reasons}}`, code one of
   * invalid_pack | partial_expected | seed_not_installable | missing_dependency | unsupported_dependency_version |
   * dependency_cycle | dependency_fingerprint_mismatch | ambiguous_bundle | bundle_too_large (400), not_admin (403),
   * version_conflict | other_version_active | ambiguous_existing | name_collision | concurrent_install |
   * dependency_conflict | plan_changed (409). A loser of a same-pack race gets the winner's answer or `concurrent_install`.
   * @param {Object} pack The pack file content.
   * @param {Object} [options]
   * @param {boolean} [options.dryRun=false] Preview only, nothing written.
   * @param {string} [options.expectedPackId]
   * @param {string} [options.expectedPackVersion]
   * @param {Object[]} [options.bundle] The pack files this pack builds on, in any order. Packs already installed in
   *   the workspace need not be sent. The whole stack is installed, or nothing is.
   * @param {string} [options.expectedPlan] The `plan_fingerprint` of a preview; the install is refused
   *   (`plan_changed`) when it would no longer do what the preview showed.
   * @returns {Promise<{status: ('installed'|'already_installed'|'dry_run'), pack_id: string, pack_version: string,
   *   fingerprint: string, types: string[], relations: string[], kit: Object, message: string,
   *   packs: Array<{pack_id: string, pack_version: string, fingerprint: string,
   *     action: ('install'|'reuse'|'built_in'), requested: boolean, needed_by: string[], types: string[],
   *     relations: string[]}>, plan_fingerprint: string,
   *   unused_bundle: Array<{pack_id: string, pack_version: string, fingerprint: string}>}>}
   */
  async installPack(pack, {
    dryRun = false, expectedPackId = null, expectedPackVersion = null, bundle = null, expectedPlan = null,
  } = {}) {
    const body = { pack, dry_run: dryRun };
    if (expectedPackId != null) body.expected_pack_id = expectedPackId;
    if (expectedPackVersion != null) body.expected_pack_version = expectedPackVersion;
    if (bundle != null) body.bundle = bundle;
    if (expectedPlan != null) body.expected_plan = expectedPlan;
    return this.api.post('/memory/ontology/packs/install', body);
  }

  /**
   * List the domain packs installed in the current workspace.
   * @returns {Promise<{items: Array<{pack_id: string, pack_version: string, fingerprint: (string|null),
   *   installed_by: (string|null), installed_at: (string|null), kit: (Object|null)}>}>}
   *   `installed_by` and `installed_at` are null on records written before the installer kept them.
   */
  async listInstalledPacks() {
    return this.api.get('/memory/ontology/packs');
  }

  // --- ONTO-CRUD-1 read / audit / migration surface -------------------------

  /**
   * List ontology types, keyset-paginated.
   * @param {Object} [options]
   * @param {string} [options.tier] working|proposed|confirmed|retired
   * @param {string} [options.layer] public|domain|private
   * @param {string} [options.packId] filter by originating pack id
   * @param {boolean} [options.hasIri] only types with (or without) an IRI
   * @param {string} [options.kind] entity | record (CORE-MEMTYPE-DECLARE-1)
   * @param {number} [options.limit=100]
   * @param {string} [options.cursor] opaque keyset continuation token
   */
  async listTypes({ tier, layer, packId, hasIri, kind, limit = 100, cursor } = {}) {
    const query = { limit: String(limit) };
    if (tier !== undefined) query.tier = tier;
    if (layer !== undefined) query.layer = layer;
    if (packId !== undefined) query.pack_id = packId;
    if (hasIri !== undefined) query.has_iri = String(hasIri);
    if (kind !== undefined) query.kind = kind;
    if (cursor !== undefined) query.cursor = cursor;
    const qs = new URLSearchParams(query).toString();
    return this.api.get(`/memory/ontology/types${qs ? '?' + qs : ''}`);
  }

  /**
   * Declare an ontology class (CORE-MEMTYPE-DECLARE-1).
   *
   * `kind: 'record'` declares a concrete record type: items may then be
   * written with `memory_type=name` through the add and structured-ingest
   * surfaces, schema-checked against `propertiesSchema` (STRICT by default —
   * violations refuse with a structured 400; the server-side literal-"false"
   * env kill-switch downgrades to WARNING).
   * Field names/enums are pinned by `memory-type-contract.json`.
   *
   * @param {string} name class name — for kind='record' this IS the memory_type
   * @param {Object} [options]
   * @param {('entity'|'record')} [options.kind='entity']
   * @param {Object} [options.propertiesSchema] field name -> {type, of?, default?, indexed?, append_only?}
   * @param {string[]} [options.requiredProperties]
   * @param {('full'|'indexed'|'append')} [options.storageStrategy] record classes only
   * @param {boolean} [options.storageSearchable] record classes only
   * @param {string} [options.iri]
   * @param {string} [options.wikidataQid]
   * @param {string} [options.displayName]
   * @param {string} [options.definition]
   * @param {string} [options.description]
   * @param {string[]} [options.aliases]
   * @param {string[]} [options.examples]
   * @param {string[]} [options.parentTypes]
   * @param {string} [options.tier='confirmed'] 'working' routes through review
   * @returns {Promise<Object>} the created type projection (incl. kind + storage facet)
   * @throws 400 invalid schema/tier/kind/strategy; 409 built-in shadowing or identity conflict
   */
  async declareType(
    name,
    {
      kind = 'entity',
      propertiesSchema,
      requiredProperties,
      storageStrategy,
      storageSearchable,
      iri,
      wikidataQid,
      displayName,
      definition,
      description,
      aliases,
      examples,
      parentTypes,
      tier = 'confirmed',
    } = {}
  ) {
    const body = { name, kind, tier };
    if (propertiesSchema !== undefined) body.properties_schema = propertiesSchema;
    if (requiredProperties !== undefined) body.required_properties = requiredProperties;
    if (storageStrategy !== undefined) body.storage_strategy = storageStrategy;
    if (storageSearchable !== undefined) body.storage_searchable = storageSearchable;
    if (iri !== undefined) body.iri = iri;
    if (wikidataQid !== undefined) body.wikidata_qid = wikidataQid;
    if (displayName !== undefined) body.display_name = displayName;
    if (definition !== undefined) body.definition = definition;
    if (description !== undefined) body.description = description;
    if (aliases !== undefined) body.aliases = aliases;
    if (examples !== undefined) body.examples = examples;
    if (parentTypes !== undefined) body.parent_types = parentTypes;
    return this.api.post('/memory/ontology/types', body);
  }

  /**
   * Declare an ontology relation (CORE-MEMTYPE-DECLARE-1; declare-only in P1).
   * Record links use record-class domain/range; edge validation is P3.
   *
   * @param {string} name
   * @param {Object} [options]
   * @param {string[]} [options.domain]
   * @param {string[]} [options.range]
   * @param {string} [options.inverseOf]
   * @param {('1:1'|'1:N'|'N:N')} [options.cardinality]
   * @param {boolean} [options.temporal]
   * @param {Object} [options.propertiesSchema]
   * @param {boolean} [options.transitive]
   * @param {boolean} [options.symmetric]
   * @param {boolean} [options.reflexive]
   * @param {string[]} [options.parentRelations]
   * @param {string} [options.iri]
   * @param {string} [options.wikidataPid]
   * @param {string} [options.displayName]
   * @param {string} [options.definition]
   * @param {string} [options.description]
   * @param {string[]} [options.aliases]
   * @param {string[]} [options.examples]
   * @param {string} [options.tier='confirmed']
   * @returns {Promise<Object>} the created relation projection
   * @throws 400 invalid tier; 409 identity-slot conflict
   */
  async declareRelation(
    name,
    {
      domain,
      range,
      inverseOf,
      cardinality,
      temporal,
      propertiesSchema,
      transitive,
      symmetric,
      reflexive,
      parentRelations,
      iri,
      wikidataPid,
      displayName,
      definition,
      description,
      aliases,
      examples,
      tier = 'confirmed',
    } = {}
  ) {
    const body = { name, tier };
    if (domain !== undefined) body.domain = domain;
    if (range !== undefined) body.range = range;
    if (inverseOf !== undefined) body.inverse_of = inverseOf;
    if (cardinality !== undefined) body.cardinality = cardinality;
    if (temporal !== undefined) body.temporal = temporal;
    if (propertiesSchema !== undefined) body.properties_schema = propertiesSchema;
    if (transitive !== undefined) body.transitive = transitive;
    if (symmetric !== undefined) body.symmetric = symmetric;
    if (reflexive !== undefined) body.reflexive = reflexive;
    if (parentRelations !== undefined) body.parent_relations = parentRelations;
    if (iri !== undefined) body.iri = iri;
    if (wikidataPid !== undefined) body.wikidata_pid = wikidataPid;
    if (displayName !== undefined) body.display_name = displayName;
    if (definition !== undefined) body.definition = definition;
    if (description !== undefined) body.description = description;
    if (aliases !== undefined) body.aliases = aliases;
    if (examples !== undefined) body.examples = examples;
    return this.api.post('/memory/ontology/relations', body);
  }

  /**
   * List ontology relation types, keyset-paginated. Mirror of `listTypes`.
   * @param {Object} [options]
   * @param {string} [options.tier] working|proposed|confirmed|retired
   * @param {string} [options.layer] public|domain|private
   * @param {string} [options.packId] filter by originating pack id
   * @param {boolean} [options.hasIri] only relations with (or without) an IRI
   * @param {number} [options.limit=100]
   * @param {string} [options.cursor] opaque keyset continuation token
   */
  async listRelations({ tier, layer, packId, hasIri, limit = 100, cursor } = {}) {
    const query = { limit: String(limit) };
    if (tier !== undefined) query.tier = tier;
    if (layer !== undefined) query.layer = layer;
    if (packId !== undefined) query.pack_id = packId;
    if (hasIri !== undefined) query.has_iri = String(hasIri);
    if (cursor !== undefined) query.cursor = cursor;
    const qs = new URLSearchParams(query).toString();
    return this.api.get(`/memory/ontology/relations${qs ? '?' + qs : ''}`);
  }

  /**
   * Resolve a single ontology type by iri/qid/name.
   * @param {string} typeId
   */
  async getType(typeId) {
    return this.api.get(`/memory/ontology/types/${encodeURIComponent(typeId)}`);
  }

  /**
   * Resolve a single ontology relation type by its identity (iri -> pid -> name).
   * @param {string} relationId
   */
  async getRelation(relationId) {
    return this.api.get(`/memory/ontology/relations/${encodeURIComponent(relationId)}`);
  }

  /**
   * Cross-entity, newest-first ontology audit feed.
   * @param {Object} [options]
   * @param {string} [options.actor]
   * @param {string} [options.action] e.g. migrate, retire
   * @param {string} [options.since] full ISO-8601 lower bound (inclusive)
   * @param {string} [options.until] full ISO-8601 upper bound (inclusive)
   * @param {number} [options.limit=200]
   */
  async listAudit({ actor, action, since, until, limit = 200 } = {}) {
    const query = { limit: String(limit) };
    if (actor !== undefined) query.actor = actor;
    if (action !== undefined) query.action = action;
    if (since !== undefined) query.since = since;
    if (until !== undefined) query.until = until;
    const qs = new URLSearchParams(query).toString();
    return this.api.get(`/memory/ontology/audit${qs ? '?' + qs : ''}`);
  }

  /**
   * Full append-only audit trail for one ontology type (oldest-first).
   * @param {string} typeId
   */
  async getTypeAudit(typeId) {
    return this.api.get(`/memory/ontology/types/${encodeURIComponent(typeId)}/audit`);
  }

  /**
   * Full append-only audit trail for one ontology relation (oldest-first).
   * @param {string} relationId
   */
  async getRelationAudit(relationId) {
    return this.api.get(`/memory/ontology/relations/${encodeURIComponent(relationId)}/audit`);
  }

  /**
   * Full append-only audit trail for a pack (oldest-first), optionally version-scoped.
   * @param {string} packId
   * @param {Object} [options]
   * @param {string} [options.packVersion] scope to one installed version; omit for all
   */
  async getPackAudit(packId, { packVersion = null } = {}) {
    const query = {};
    if (packVersion !== null) query.pack_version = packVersion;
    const qs = new URLSearchParams(query).toString();
    return this.api.get(`/memory/ontology/packs/${encodeURIComponent(packId)}/audit${qs ? '?' + qs : ''}`);
  }

  /**
   * Reclassify every instance of `fromId` onto `toId`. Both types stay live.
   * @param {string} fromId
   * @param {string} toId
   * @param {Object} params
   * @param {string} params.reason why the migration is being performed (audit evidence)
   * @param {number} [params.batchSize=500] instance edges rewritten per chunk
   * @param {('refuse'|'skip')} [params.onViolation='refuse'] record migrations:
   * strict preflight or migrate valid items and report skipped ids. Ignored for entities.
   * @returns {Promise<Object>} Always includes moved_item_ids, skipped_items,
   * vector_metadata_updated, vector_metadata_missing, vector_metadata_failed and
   * searchable_mismatch_count alongside the original fields. They are additive with
   * defaults, so an entity migration returns them empty/zero rather than omitting
   * them — callers never branch on kind to read a response.
   */
  async migrateTypeInstances(fromId, toId, { reason, batchSize = 500, onViolation = 'refuse' }) {
    const body = { reason, batch_size: batchSize };
    // Keep the established entity migration request shape when the server's
    // default strict-preflight behavior is selected.
    if (onViolation !== 'refuse') body.on_violation = onViolation;
    return this.api.post(
      `/memory/ontology/types/${encodeURIComponent(fromId)}/migrate-to/${encodeURIComponent(toId)}`,
      body
    );
  }

  /**
   * Retire this workspace's own confirmed record class.
   * Deliberately narrow: the server refuses (400) unless the type resolves to the
   * workspace's PRIVATE layer AND is kind 'record'. Public and pack classes are
   * shared vocabulary — retiring `decision` would disable a built-in memory type
   * for the whole workspace. Entity classes use the curation queue instead.
   * @param {string} typeId ontology type identifier
   * @param {string} reason audit evidence for the retirement
   * @returns {Promise<{ok: boolean}>}
   */
  async retireType(typeId, reason) {
    return this.api.post(`/memory/ontology/types/${encodeURIComponent(typeId)}/retire`, { reason });
  }

  // --- ONTO-HITL-CURATE-1 curation queue surface ---------------------------

  /**
   * List ontology review queue items, keyset-paginated.
   * @param {Object} [options]
   * @param {string} [options.tier] working|proposed
   * @param {string} [options.assignee] filter by review assignee
   * @param {string} [options.source] filter by source string
   * @param {number} [options.limit=100]
   * @param {string} [options.cursor] opaque keyset continuation token
   */
  async listReviewQueue({ tier, assignee, source, limit = 100, cursor } = {}) {
    const query = { limit: String(limit) };
    if (tier !== undefined) query.tier = tier;
    if (assignee !== undefined) query.assignee = assignee;
    if (source !== undefined) query.source = source;
    if (cursor !== undefined) query.cursor = cursor;
    const qs = new URLSearchParams(query).toString();
    return this.api.get(`/memory/ontology/queue${qs ? '?' + qs : ''}`);
  }

  /**
   * Approve one ontology review type.
   * @param {string} typeId private-layer ontology type name
   * @param {Object} [options]
   * @param {string} [options.expectedTier] optional optimistic tier precondition
   */
  async approveReviewType(typeId, { expectedTier } = {}) {
    const body = {};
    if (expectedTier !== undefined) body.expected_tier = expectedTier;
    return this.api.post(`/memory/ontology/queue/${encodeURIComponent(typeId)}/approve`, body);
  }

  /**
   * Reject one ontology review type.
   * @param {string} typeId private-layer ontology type name
   * @param {Object} [options]
   * @param {string} [options.expectedTier] optional optimistic tier precondition
   */
  async rejectReviewType(typeId, { expectedTier } = {}) {
    const body = {};
    if (expectedTier !== undefined) body.expected_tier = expectedTier;
    return this.api.post(`/memory/ontology/queue/${encodeURIComponent(typeId)}/reject`, body);
  }

  /**
   * Merge one ontology review type into another type.
   * @param {string} typeId private-layer ontology type name being reviewed
   * @param {string} intoId destination type identifier
   * @param {Object} [options]
   * @param {string} [options.expectedTier] optional optimistic tier precondition
   */
  async mergeReviewType(typeId, intoId, { expectedTier } = {}) {
    const body = { into_id: intoId };
    if (expectedTier !== undefined) body.expected_tier = expectedTier;
    return this.api.post(`/memory/ontology/queue/${encodeURIComponent(typeId)}/merge`, body);
  }

  /**
   * Edit and promote one ontology review type.
   * @param {string} typeId private-layer ontology type name being reviewed
   * @param {Object} edits edit payload accepted by the service
   * @param {Object} [options]
   * @param {string} [options.expectedTier] optional optimistic tier precondition
   */
  async editPromoteReviewType(typeId, edits, { expectedTier } = {}) {
    const body = { edits };
    if (expectedTier !== undefined) body.expected_tier = expectedTier;
    return this.api.post(`/memory/ontology/queue/${encodeURIComponent(typeId)}/edit-promote`, body);
  }

  /**
   * Assign or clear the reviewer for one ontology review type.
   * @param {string} typeId private-layer ontology type name being reviewed
   * @param {string|null} assignee reviewer identifier, or null to clear assignment
   */
  async assignReviewer(typeId, assignee) {
    return this.api.post(`/memory/ontology/queue/${encodeURIComponent(typeId)}/assign`, { assignee });
  }

  /**
   * Apply a curation action to many ontology review types.
   * @param {string} action approve|reject|merge|edit_promote|assign
   * @param {string[]} ids private-layer ontology type names to process
   * @param {Object} [options]
   * @param {Object} [options.params] action-specific params
   * @param {string} [options.expectedTier] optional optimistic tier precondition
   */
  async bulkReviewAction(action, ids, { params, expectedTier } = {}) {
    const body = { action, ids, params: params === undefined ? {} : params };
    if (expectedTier !== undefined) body.expected_tier = expectedTier;
    return this.api.post('/memory/ontology/queue/bulk', body);
  }
}
