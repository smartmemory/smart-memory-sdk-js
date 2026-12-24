# @smartmemory/sdk-js

**Version:** see `package.json` (or `npm view @smartmemory/sdk-js version`)

Unified JavaScript SDK for [SmartMemory](https://smartmemory.ai) — consolidates authentication and API client logic across all SmartMemory frontend applications.

## Features

- **API key auth**: Server-side scripts and services authenticate with a static key, no token management
- **SSO auth (Clerk)**: Cookie-based session bootstrap via `/auth/me`; redirect to Clerk IdP for login
- **Automatic token refresh**: Single-flight deduplication prevents race conditions
- **80+ API methods**: Full coverage of SmartMemory's REST API across 10 domain modules
- **React bindings**: Provider, hooks, and route protection components
- **Zero runtime dependencies**: Framework-agnostic core with optional React layer
- **Tiny bundle**: 5.6 KB gzipped (main entry)

## Installation

```bash
npm install @smartmemory/sdk-js
```

## Quick Start

Pick the auth mode that matches where your code runs:

| Mode | Use it for | Config |
|------|------------|--------|
| API key | Server-side code: scripts, workers, backends | `apiKey` (the mode is set to `apiKey` for you) |
| SSO | Browser apps behind SmartMemory sign-in (Clerk) | `mode: 'sso'` |
| Custom | Your own login endpoint and token refresh | `mode: 'custom'` |

### API Key Mode (server-side)

Create a key in the [SmartMemory dashboard](https://www.smartmemory.ai/dashboard) (Settings, then API Keys) and keep it in an environment variable. Never ship an API key to a browser.

```javascript
import { SmartMemoryClient } from '@smartmemory/sdk-js';

const client = new SmartMemoryClient({
  apiKey: process.env.SMARTMEMORY_API_KEY,
  apiBaseUrl: 'https://api.smartmemory.ai',
});

// The key is sent as a bearer token on every request. There is no session to bootstrap or refresh.
const receipt = await client.memories.create({ content: 'Customer prefers email over phone', memoryType: 'semantic' });
await client.memories.awaitReceipt(receipt); // the save is a receipt, wait for its terminal fate when you need it
const results = await client.memories.search('contact preference', { topK: 5 });
```

Types ship with the package (`types/index.d.ts` for `@smartmemory/sdk-js`, `types/core.d.ts` for `@smartmemory/sdk-js/core`). `policy.recordEnforcementEvent(event, { signal })`, `memories.search(query, { signal })` and `memories.create({ ..., signal })` (or `memories.create(params, { signal })`) take an optional `AbortSignal`. An aborted call rejects with the signal's own reason object, unchanged (an `AbortError` by default), ends a pending retry wait at once, and makes no request when already aborted; to retry a cancelled save under the same key, pass your own `idempotencyKey`. The SDK's error messages, error properties and console lines never carry a credential it holds or a credential-shaped value: an error thrown by your transport (`fetchFn` or global `fetch`) is reported by its class name and code only, and service error text is kept with credentials removed. The one value passed back untouched is your own abort reason.

### SSO Mode (browser apps, Clerk-backed)

```javascript
import { SmartMemoryClient } from '@smartmemory/sdk-js';

const client = new SmartMemoryClient({
  mode: 'sso',
  apiBaseUrl: 'http://localhost:9001',
  webAppUrl: 'http://localhost:5173',
  endpoints: { refresh: '/auth/refresh' }
});

// In SSO mode, auth is bootstrapped via /auth/me using the sm_access_token cookie
// set by the Clerk-hosted login flow. No local login form or token URL params.
await client.auth.bootstrapSession();   // calls GET /auth/me, credentials: 'include'

// If unauthenticated, redirect to the Clerk IdP:
if (!client.auth.isAuthenticated()) {
  window.location.href = client.auth.getLoginUrl(window.location.href);
}

// Use the API (cookie auth is automatic)
const memories = await client.memories.list({ limit: 10 });
```

### React

```jsx
import { SmartMemoryProvider, useAuth, useSmartMemory } from '@smartmemory/sdk-js/react';

function App() {
  return (
    <SmartMemoryProvider
      mode="sso"
      apiBaseUrl="http://localhost:9001"
      webAppUrl="http://localhost:5173"
      endpoints={{ refresh: '/auth/refresh' }}
    >
      <Dashboard />
    </SmartMemoryProvider>
  );
}

function Dashboard() {
  const { isAuthenticated, user, logout } = useAuth();
  const client = useSmartMemory();
  const [error, setError] = useState(null);

  // logout() rejects when the server refused it or could not be reached: the user is still signed in.
  // If it keeps failing, client.auth.clearLocalAuth({ reason: 'user' }) forgets the sign-in on this device only.
  const signOut = () => logout().catch(() => setError('Sign-out failed, please try again'));

  if (!isAuthenticated) return <LoginRedirect />;

  return (
    <div>
      <p>Welcome, {user.name}</p>
      <button onClick={signOut}>Logout</button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
```

### Browser analytics (optional)

The analytics entry point is browser-only and intentionally separate from the core and React bindings. Install its optional `posthog-js` peer only in apps that use analytics:

```bash
npm install posthog-js
```

```jsx
import { PostHogProvider } from 'posthog-js/react';
import {
  AnalyticsIdentity,
  createAnalyticsConfig,
} from '@smartmemory/sdk-js/react/analytics';

const analytics = createAnalyticsConfig({
  app: 'web',
  apiKey: import.meta.env.VITE_PUBLIC_POSTHOG_KEY,
  apiHost: import.meta.env.VITE_PUBLIC_POSTHOG_HOST,
});

// Keep the existing child passthrough when analytics.apiKey is null.
const root = analytics.apiKey
  ? <PostHogProvider apiKey={analytics.apiKey} options={analytics.options}><App /></PostHogProvider>
  : <App />;

function IdentityAdapter() {
  const { user, isAuthenticated, workspaceId } = useAuth();
  return <AnalyticsIdentity {...{ user, isAuthenticated, workspaceId }} />;
}
```

This subpath also exports `captureProductEvent`, `captureException`, and `resetAnalytics`. It is not re-exported from `@smartmemory/sdk-js/react`, so non-browser consumers never load PostHog.

## Entry Points

| Import | Contents |
|--------|----------|
| `@smartmemory/sdk-js` | SmartMemoryClient, AuthCore, TokenManager, all domain APIs, APIError |
| `@smartmemory/sdk-js/core` | Everything above + BaseAPI, RefreshManager, SSOManager (internal access) |
| `@smartmemory/sdk-js/react` | SmartMemoryProvider, useAuth, useAuthState, useAuthActions, useSmartMemory, AuthWrapper |
| `@smartmemory/sdk-js/react/recovery` | Blank-page recovery for every UI: `<RecoveryBoundary app="...">` (stale-chunk auto-reload once, new-version prompt fallback, crash card), `installRecovery`, `useSessionDraft` |
| `@smartmemory/sdk-js/react/analytics` | Browser-only strict PostHog config, identity, product-event, exception, and reset helpers (optional `posthog-js` peer) |
| `@smartmemory/sdk-js/fetch` | createAuthFetch, installInterceptor |

## Configuration

```javascript
const client = new SmartMemoryClient({
  // Required: an auth mode and the API base
  apiKey: 'sm_live_...',            // API key mode, server-side (the mode becomes 'apiKey')
  // or
  mode: 'sso' | 'custom',        // browser session modes
  apiBaseUrl: 'http://localhost:9001',

  // SSO mode only
  webAppUrl: 'http://localhost:5173',
  allowedRedirectHosts: ['studio.smartmemory.ai'],

  // Optional
  endpoints: {
    refresh: '/auth/refresh',   // token refresh
    logout: '/auth/logout'      // optional override; the default for cookie sessions (sso). null: local sign-out only
  },
  storage: 'localStorage',      // 'localStorage' | 'sessionStorage' | 'memory' (apiKey clients default to 'memory')
  persistWorkspace: false,      // true: remember the last workspace; client.restoreWorkspacePreference() re-checks it; no workspace is active until it passes or one is chosen
  tokenKeys: {                   // custom storage key names
    access: 'smart_memory_auth_token',
    refresh: 'smart_memory_refresh_token',
    user: 'smart_memory_user',
    tenant: 'smart_memory_tenant_id',
    team: 'smart_memory_team_id'
  },
  onTokenRefresh: (newToken) => {}  // callback after successful refresh
});
```

## Domain APIs

### Expertise Layer

SmartMemory's [expertise layer](https://docs.smartmemory.ai/smartmemory/concepts/expertise-vs-knowledge) — `decision`, `constraint`, `learned`, `opinion`, `reasoning`, `observation` — surfaces in this SDK via `client.decisions.create()` (with structured `rejectedAlternatives` / `rationale` / `constraints`) for capture and via `client.memories.search(query, { expertise: true })` for partitioned recall.

```javascript
// Capture
await client.decisions.create({
  title: 'Adopt FalkorDB',
  rejectedAlternatives: ['Neo4j', 'Memgraph'],
  rationale: 'Smallest ops surface; vector-native; permissive license.',
  constraints: ['Must support Cypher subset'],
});

// Recall — typed-dict, partitioned by expertise type
const results = await client.memories.search('graph db choice', { expertise: true });
// { decision: [...], constraint: [...], learned: [...],
//   opinion: [...], reasoning: [...], observation: [...] }
```

Default `client.memories.search(query)` returns the flat list — no breaking change. The `{ expertise: true }` option switches the response shape; the SDK passes it through verbatim.

### Memories

```javascript
// 2.0 saves resolve to a receipt (run_id, status_url, revision), not the stored item.
const receipt = await client.memories.create({ content: 'text', memoryType: 'semantic' });
const done = await client.memories.awaitReceipt(receipt, { timeoutMs: 30000 }); // done.client_timed_out === true if still pending
// A terminal receipt is not by itself a completed save: check done.outcome. A background save can end with
// processing_stage 'failed' (outcome 'failed', error.code 'extraction_failed': the note stays stored, the model reader
// failed) or 'deleted' (outcome 'no_op': the note was deleted before the reader wrote).
client.memories.get(id);
// Edit. The answer is the service body, or a held answer when the workspace reviews note edits (the note is unchanged).
const result = await client.memories.update(id, { content: 'updated' });
if (isHeldForReview(result)) console.log('waiting for approval', result.review_id); // import { isHeldForReview }
// With expectedRevision the answer is a save receipt, and a stale revision rejects with AdmissionConflictError (409).
// The hosted service does not support expectedRevision yet and answers 422 expected_revision_unsupported.
// A receipt from the older save path has no revision, so check it before passing it.
const { revision } = receipt;
if (typeof revision === 'string' || typeof revision === 'number') {
  const edited = await client.memories.update(id, { content: 'updated' }, { expectedRevision: revision });
}
client.memories.delete(id);
client.memories.list({ limit: 50, offset: 0, type: 'semantic' });
client.memories.search('query', { topK: 5, enableHybrid: true });
client.memories.searchAdvanced('query', { algorithm: 'query_traversal' });
// Time travel and provenance (auditable memory)
client.memories.search('query', { asOfDate: '2026-06-01T00:00:00Z', includeSuperseded: true });
client.memories.explain(memoryId); // origin, version audit, supersession lineage, chain verification
client.memories.ingest('content', { extractorName: 'llm' });
client.memories.ingestDocument('https://example.com/guide.pdf', {
  sourceType: 'pdf', chunkSize: 2000, chunkStrategy: 'paragraph',
  reference: true, context: { origin: 'import:docs' }
});
client.memories.getSummary();
client.memories.link(sourceId, targetId, 'RELATED');
client.memories.enrich(itemId, ['routine1']);
client.memories.getHistory(itemId);
client.memories.timeTravel(timestamp);
client.memories.rollback(itemId, { toVersion: 3 });
client.memories.runClustering(0.1, false);
```

`ingestDocument` fetches a public HTTP(S) URL. It rejects text, file paths, and
other URL schemes before sending a request. The former
`ingestDocument(content, { source, title })` call still uses `source` when it is
an HTTP(S) URL, but warns once; the service ignores `content` and `title`.

### Decisions

```javascript
client.decisions.list({ status: 'pending' });
client.decisions.listPending(50);
client.decisions.getProofTree(decisionId, 5);
client.decisions.getFuzzyConfidence(decisionId);
const history = await client.decisions.getHistory(decisionId, { limit: 25 });
// next page: every entry exactly once, even at tied instants (`before` is deprecated)
const more = history.truncated ? await client.decisions.getHistory(decisionId, { limit: 25, cursor: history.next_cursor }) : null;
const sites = await client.decisions.getSites(decisionId, { at: '2026-10-15T00:00:00Z' });
const changes = await client.decisions.listAutoChanges({ status: 'unchecked' });
```

A decision detail read includes `display_status` for the screen label. During a
site rollout the label can be `replaced` while `status` is still `active`.
Use `getSites` to find the rule in force at a particular site.

#### Decision effects

`getDecisionEffects(id)` reads the standing graph for today. Pass `{ as_of: '2025-12-15', show_retired: true }` as the second argument to read a date and include retired rules. Both fields are optional. Pass `{ signal }` as the third argument to cancel the request. Preview a draft before saving it.
The preview and commit snapshots include the conflict IDs, review hops and totals.

```javascript
const draft = 'Move email to the US vendor to cut cost';
const preview = await client.decisions.previewDecisionEffects(draft);
const resolutions = {}; // Use an empty map when the preview has no conflicts.
for (const conflict of preview.conflicts) {
  resolutions[conflict.id] = await chooseResolution(conflict); // Your app asks the user.
}
const result = await client.decisions.commitDecisionEffects(draft, resolutions);
```

Each choice is `{ choice: 'replace' }`, `{ choice: 'keep_both_scoped', scope: 'Marketing email' }`,
or `{ choice: 'cancel' }`. Cancellation returns `{ status: 'cancelled' }`. Commit checks the
conflicts again. An unsettled conflict raises an `APIError` with status 409 and the conflict IDs
in the response body (`error.detail`). Budget exhaustion raises an `APIError` with status 429.
A numeric Retry-After header is available as `error.retryAfterMs`.

```javascript
await client.decisions.addDecisionDependsOn(dependentId, targetId);
await client.decisions.confirmDecisionDependsOn(dependentId, targetId);
await client.decisions.removeDecisionDependsOn(dependentId, targetId);
```

The snapshot's `suggestedLinks` setting is `suggest_only`, `dashed` (default), or `treat_as_real`.
Read `suggestions` for listed links, `edge.suggested` for link provenance, and
`node.viaSuggested` for decisions reached through a suggested link.
TypeScript callers can import the `DecisionEffectsSnapshot` and `Resolution` types
from `@smartmemory/sdk-js/decisionEffects`.

### Site validity schedules

`SM-SCOPED-VALIDITY-1` adds `businessScope: { site }` and `validAt` to memory search
and decision list, search, get and provenance reads. A site is an exact business key.
Tenant and workspace authorization still come from the authenticated client.
Omitting `validAt` uses the service's request-start time. `asOf` on decision reads
and `asOfDate` on memory search select the independent transaction history.

```javascript
const scopeGoLives = [
  { scope: { site: 'A' }, valid_from: new Date('2026-02-01T00:00:00Z') },
  { scope: { site: 'B' }, valid_from: '2026-02-15T00:00:00Z' },
];
const scheduled = await client.decisions.supersede(decisionId, {
  new_content: 'Amended CRF guidance', reason: 'Site rollout', scopeGoLives,
});
const effective = { businessScope: { site: 'B' }, validAt: new Date('2026-02-08T00:00:00Z') };
await client.decisions.get(decisionId, effective);
await client.decisions.list(effective);
await client.decisions.search('CRF guidance', 20, effective);
await client.decisions.getProvenance(decisionId, effective);
await client.memories.search('CRF guidance', { ...effective, topK: 1 });

await client.memories.supersede(oldId, { content: 'Amended rule', reason: 'Rollout', scopeGoLives });
await client.memories.supersedeLink(oldId, existingNewId, 'Rollout', { scopeGoLives });
// Initial decision schedules use the same option.
await client.decisions.create({ content: 'Original rule', scopeGoLives: [
  { scope: null, valid_from: '2026-01-01T00:00:00Z' },
] });
```

Dates serialize to UTC ISO strings. Schedule entry fields stay `scope` and
`valid_from`. An explicit `scope: null` schedules the sponsor default. Activated
exact-site entries take precedence, with sponsor fallback until a site's activation.
Site-only rollouts preserve the predecessor for other sites and the sponsor.
Scoped replacements return `{ status: 'scheduled', old_item_id, new_item_id,
scope_go_lives, recorded_at }`. Legacy calls without these options keep their
existing request shapes and responses. `validFrom` on replacement writes is the
legacy global effective date and cannot combine with `scopeGoLives`.
Invalid schedules and conflicts reject with `APIError`, retaining `status` and
server `detail`. Replacement methods do not automatically retry these errors.

### Graph

```javascript
client.graph.getNeighbors(itemId);
client.graph.addEdge(sourceId, targetId, 'RELATED', { weight: 0.5 });
client.graph.getHealth();
client.graph.getInferenceRules();
client.graph.runInference(['transitivity']);
```

### Vector

Read-only views of the vector index (`/memory/vector/*`, WEB-VECTOR-SEARCH-TAB-1). Counts and hits are in the caller's scope. Embeddings are preview-only (first 16 floats), never the full vector. The server clamps `topK` (50 for `query`, 20 for `inspect`) and `limit` (200), so the client sends what you pass. Every method also takes an optional `signal` (`AbortSignal`).

```javascript
const stats = await client.vector.stats();          // backend, embedder, collections, capabilities, warnings
const res = await client.vector.query({ text: 'auth decisions', topK: 5, memoryType: 'semantic' });
await client.vector.query({ embedding: [/* ... */], collection: 'memory', includeEmbedding: true });
res.hits.forEach(h => console.log(h.item_id, h.score, h.snippet));   // score in [0, 1], best first

const detail = await client.vector.inspect('item-id', { topK: 10 }); // item, neighbours (item excluded), space

let page = await client.vector.missing({ limit: 50 });               // memories with no usable vector
while (page.next_cursor) page = await client.vector.missing({ limit: 50, cursor: page.next_cursor });
const map = await client.vector.projection({ dims: 3 });              // 2D/3D coordinates + ids, never embeddings
// page.total is null when the backend cannot count cheaply
```

Errors are `APIError`s. 404 is `VectorNotFoundError` (unknown collection, item not visible, or no vector row: `error.detail.detail === 'no_vector'`), 501 is `VectorUnsupportedError` (the backend lacks the capability, for example `capabilities.missing_list` is false) and 503 is `VectorSubstrateError` (backend substrate error, never an empty page). All three are exported and keep `error.status` and `error.detail`.

### Teams

```javascript
client.teams.list();
client.teams.create({ name: 'Engineering' });
client.teams.get(teamId);
client.teams.update(teamId, { name: 'New Name' });
client.teams.delete(teamId);
client.teams.getMembers(teamId);
client.teams.addMember(teamId, userId, 'admin');
client.teams.updateMember(teamId, userId, 'member');
client.teams.removeMember(teamId, userId);
client.teams.setMemberReadOnly(teamId, userId, true); // org admin only; responses carry read_only
```

### Workflows

Workflows, the items placed on them and every move (SM-WORKFLOW-SERVICE-1 routes). A private workflow is visible only to its owner; another member's id is a 404 like an unknown id. History is append-only.

```javascript
const wf = await client.workflows.create({
  name: "Rina's Posts", level: 'private', item_kinds: ['post idea'],
  stages: [{ label: 'Idea', marker: 'open' }, { label: 'Drafting', marker: 'open' }],
});
const { placement } = await client.workflows.createPlacement(wf.id, { kind: 'post idea', id: 'post-why-memory' });
await client.workflows.appendMove(placement.id, { to: 'Drafting', by: memberId, via: 'ensemble', idempotencyKey: 'draft-1' });
const history = await client.workflows.history({ kind: 'post idea', id: 'post-why-memory' }); // newest first
```

Admins open another member's private workflow on purpose with `{ adminOpen: '<reason>' }` (logged). `client.workflows.errorCode(error)` reads the contract error code.

### Other APIs

```javascript
// Profiles & LLM Keys
client.profiles.list();
client.profiles.get('default');
client.profiles.getLLMKeys();
client.profiles.updateLLMKeys({ openai_key: 'sk-...', gemini_key: 'AIza...' });

// Subscriptions
client.subscriptions.getCurrent(); // { can_manage_billing, billing_refusal: '' | 'api_key' | 'not_admin' | 'comp', ... }
client.subscriptions.upgrade('pro');
client.subscriptions.createCheckoutSession('pro', 'monthly');
client.subscriptions.grantBillingManager('user_id'); // org admins only
client.subscriptions.revokeBillingManager('user_id');
client.subscriptions.listBillingManagers(); // { user_ids: [...] }, any signed-in member, plus members: [...] for org admins

// Usage
client.usage.getDashboard();
client.usage.getCurrent();
client.usage.getTiers();

// Agents
client.agents.list();
client.agents.create({ name: 'Researcher' });

// Insights
client.insights.getHealth();
client.insights.getReflection();
client.insights.getMaintenanceStatus();
client.insights.getPlugins();

// Auth API (signup, password reset, API keys)
client.authAPI.signup({ email, password, fullName });
client.authAPI.getCurrentUser();
client.authAPI.requestPasswordReset(email);
client.authAPI.createAPIKey(name, scopes);
client.authAPI.listAPIKeys();
client.authAPI.revokeAPIKey(keyId);
```

## Session and connection recovery

```javascript
import { createAuthFetch, installInterceptor } from '@smartmemory/sdk-js/fetch';
import { subscribeProgress } from '@smartmemory/sdk-js/progress';

// Inject into app services/adapters. Neither helper changes globalThis.fetch.
const apiFetch = createAuthFetch(client.auth);
const scopedFetch = installInterceptor(client.auth, {
  apiBases: ['https://studio-api.example.com'], // explicitly trusted extra API base
  urlPatterns: ['/api/', '/memory/'],          // optional additional restriction
});
const response = await apiFetch(`${client.auth.apiBaseUrl}/memory/list`);

const unsubscribe = client.connection.subscribe(({ status, reason }) => {
  // Render connected | reconnecting | signed_out and the reason (string or null).
  renderConnectionStatus(status, reason);
});
const stream = subscribeProgress({
  baseUrl: client.auth.apiBaseUrl,
  auth: client.auth, // current headers on EVERY connection, including cookie sessions
  onEvent: event => renderProgress(event),
  onReconnect: () => console.warn('Progress reconnecting'),
  onError: error => showTerminalError(error),
});
// On unmount, logout, or workspace change:
stream.close();
unsubscribe();
```

`BaseAPI` JSON/binary requests and the fetch helpers share one policy: a 401
refreshes the session and retries once with current headers. Refresh is
single-flight per AuthCore, includes cookies when configured, and echoes the
`sm_csrf` cookie as `x-csrf-token` through `getRequestOptions`. A refresh 401/403
or a second request 401 clears local auth. Ordinary request 403 does not refresh
or sign out. A network/429/5xx refresh failure throws `SessionRefreshError` with
`recoverable: true`, retains auth, and reports `reconnecting`. No mutation is
replayed after an ambiguous network failure. Request bodies, cancellation, and
workspace scope are preserved; a workspace change cancels recovery.

`client.connection` and `client.auth.connection` are the same observable.
`subscribe(listener)` immediately emits `{ status, reason }` and returns an
unsubscribe function; `snapshot` reads current state. Failures are tracked per
request URL and per stream, so unrelated successes cannot hide them. `connected`
means no currently recorded connection failure, not a proactive health probe.
Requests are retried only on 401; apps retain ownership of ordinary polling and
retrying failed reads. Streams reconnect automatically with exponential delay
from 1 second to a 30-second cap, indefinitely for transient failures and EOF.
Online/visible events resume immediately. Auth recovery retries once on 401;
other 4xx except 408/429 terminate through `onError`.

Scope streams resume using the exact SSE `id` in `since` and `Last-Event-ID`.
Run streams use `runId` and the next inclusive `fromSeq` boundary. Server scope
replay may repeat the boundary event: consumers should deduplicate event IDs or
`(run_id, seq)`. `close()` cancels timers, aborts transport, removes listeners,
and suppresses stale callbacks. Recreate a subscription on workspace change;
the SDK refuses to carry a cursor across workspaces. For deliberate finite
replay, set `reconnect: false` and optionally `onComplete`; EOF then completes.
Static `token`/`apiKey` remain supported, but automatic session refresh requires
`auth`. `getHeaders()` can provide live synchronous headers. `fetchFn` injects
a transport for either fetch helpers or progress; passing a raw transport avoids
stacking recovery wrappers.

**Interceptor migration:** `installInterceptor(auth, options)` now returns an
injectable fetch function, **not an uninstaller**. Replace old global-install
call sites and route their API calls through that function (or
`createAuthFetch`). No global fetch mutation is performed. Credentials/recovery
are restricted to `auth.apiBaseUrl` plus explicitly configured `apiBases`, with
origin and path-boundary matching. `/auth/*` requests bypass the wrapper to avoid
recursive refresh; auth bootstrap remains owned by AuthCore/app code. Pass the
actual method/headers to `getRequestOptions` for custom cookie-auth mutations.

TypeScript declarations ship for `/fetch`, `/progress`, and `/connection`.
The latter exports `ConnectionStatus`, `SessionRefreshError`, and the structural
`RecoveryClient`, `RecoveryAuth`, `ConnectionSnapshot`, and `ConnectionState`
types. Existing JavaScript client/domain APIs retain their prior typing surface.

## Migration from AuthService.js

Replace the per-app AuthService pattern:

```diff
- import { authService } from '../services/AuthService';
- import { authFetch } from '../services/AuthService';
+ import { SmartMemoryClient } from '@smartmemory/sdk-js';
+
+ const client = new SmartMemoryClient({
+   mode: 'sso',
+   apiBaseUrl: import.meta.env.VITE_API_URL,
+   webAppUrl: import.meta.env.VITE_WEB_APP_URL,
+   endpoints: { refresh: '/auth/refresh' }
+ });

- authService.getLoginUrl()
+ client.auth.getLoginUrl()

- authService.storeCallbackTokens(searchParams)
+ client.auth.storeCallbackTokens(searchParams)

- authFetch('/memory/list')
+ client.memories.list()
```

## Development

```bash
npm install
npm test              # run tests
npm run test:watch    # watch mode
npm run test:coverage # with coverage
npm run build         # production build
```

## License

MIT, see [LICENSE](LICENSE).

## Documentation

Full SmartMemory documentation: https://docs.smartmemory.ai

## Lexical search migration

Search uses `lexical` with default weight 0.8. Replace removed `contains` and `keyword-bm25` channel weights explicitly. A zero weight disables lexical, and omission preserves the existing default/profile behavior. Required lexical unavailability fails the whole search. Service callers receive 400 for query/name validation and 503 for unavailable indexes.

Use `memory.search(query, {channelWeights: {lexical: 0}})`. The optional JS property forwards `channel_weights` without a REST signature change.

Quiesce old writers before first-open indexing. Verify the engine capability pin and use `sm rebuild --lexical` for recovery. [Migration, targets and measured limitations](https://github.com/smartmemory/smart-memory-docs/blob/main/docs/features/CORE-LEXICAL-INDEX-1/migration.md).

### SDK-2.0-RETRY-SAFETY-1

Each save or stage submission binds its retries to the initial workspace, tenant,
principal, session and API endpoint. A change raises `SubmitScopeChangedError`
(`code=submit_scope_changed`) before another send, including a 401 recovery replay.
The error retains `idempotencyKey`. Token refresh for the same session and principal
can proceed. Check the original workspace before deliberately submitting again.
