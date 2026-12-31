## Unreleased - Confirm pattern deletion counts (BUG-PATTERN-DELETE-COUNT-1)

- Support the optional expectedStored argument on deletePattern and the stored field on pattern lists.

## Unreleased - The rules of the installed packs: preview, activate, findings, state of the check (PACKS-RULES-SURFACES-1, 2026-12-28)

- feat: `OntologyAPI` has `previewPackRules`, `activatePackRules`, `listPackRuleFindings` and `getPackRulesCheck`. A finding is listed only for a person who can read every record it leans on, and the page does not tell that one was left out.
- feat: an error of these methods carries `code` and `reasons`. A failure is never an empty page.
- Needs a service that carries PACKS-RULES-SURFACES-1 with the `packs_rules` switch on. Everywhere else they give a 404 with the code `switch_off`.
- test: `tests/ontology-pack-rules.test.js`.

## Unreleased - What an empty value does in an update (BUG-PATCH-CLEAR-FIELD-DROPPED-1, 2026-12-25)

- docs: `memories.update` says that `null`, `''` and `{}` in `metadata` or `properties` remove the field, that `[]` is a value, and that a field which may not be emptied rejects with 422 `field_not_clearable`. The SDK already sent the values as given. No code change.
- Needs a service that carries BUG-PATCH-CLEAR-FIELD-DROPPED-1.
- test: `tests/unit/api/MemoryAPI.test.js`.
## Unreleased - Review of types and patterns: undo, decisions and notes (SDK-ONTOLOGY-REVIEW-1, 2026-12-25)

- feat: `OntologyAPI` has `undoOntologyDecision`, `listReviewedTypes`, `getOntologyDecisions`, `getTypeNotes`, `listReviewPatterns`, `getPatternNotes` and `updateOntologyPattern`. The older list methods stay as they are.
- feat: errors of the review queue and pattern methods carry `code` and `decision` (the decision that stands now, else null).
- change: a write of these methods whose answer was lost rejects with the code `outcome_unknown` and the message "We could not confirm whether this was saved. Reload to see the current state." That covers a lost connection, an unreadable success and an error page of a server in between. It is sent once and never repeated by the SDK. Only `could_not_save` says that nothing changed.
- fix: a type or pattern name is sent as one encoded path segment, also in `deletePattern` and `unhideType`. A name that is empty, `.` or `..` is refused with a `TypeError` before a request, because a URL drops it and would reach another route.
- types: `APIError` has the optional fields `code` and `decision`; `types/gen` regenerated with `node scripts/build-types.mjs`.
- Needs a service that carries the review contract (`ontology-review-contract.json`, WEB-ONTOLOGY-REVIEW-PAGE-1).
- test: `tests/unit/api/OntologyCurateAPI.test.js`.

## Unreleased - What changed in the rules between two dates (DECISION-COMPARE-DATES-1, 2026-12-24)

- feat: `decisions.compareDates({ from, to, site })` reads `GET /memory/decisions/compare`: the rules added, replaced, retracted, restored or ended between two dates, with the old and new text, when each took effect and who recorded it, plus `counts` (with `unchanged`) and `undated`. A bare day is the end of that day, UTC. Refusals keep their `code` (`invalid_date`, `reversed_dates`, `invalid_site`).
- fix: `compare` is a reserved segment under `/memory/decisions/`, so an id spelled that way is refused before a request.
- Needs a service that carries DECISION-COMPARE-DATES-1.
- test: `tests/unit/api/CompareDates.test.js` (recorded responses).

## Unreleased - A review answer can say which recorded answer it was given on (BUG-REVIEW-SETTLE-NO-EXPECTED-ANSWER-1, 2026-12-24)

- feat: `reasoning.settleReview(reviewId, { action, reason, expectedAnswerTag })` sends the `answer_tag` of the row that was read as `expected_answer_tag`. When the recorded answer changed since, the service answers 409 and your answer is not recorded. Without it nothing changes.
- Needs a service that carries this change. An older one refuses the field with 422, and its rows have no `answer_tag`.
## Unreleased - An import leaves out notes deleted in the workspace (BUG-SERVICE-IMPORT-BRINGS-BACK-DELETED-1)

- feat: `importOkf(archive, { restoreDeleted: true })` brings back notes that were deleted in the workspace after the backup was made. Without it they stay out, and `deleted_here` in the answer says so (`left_out`, `others_left_out`).
- Needs a service that carries BUG-SERVICE-IMPORT-BRINGS-BACK-DELETED-1. An older one ignores the option and brings deleted notes back.
- test: `tests/unit/api/OkfPortability.test.js`, `tests/types/consumer.ts`.

## Unreleased - A save receipt that says failed or deleted is read (BUG-SDK-RECEIPT-REFUSES-END-STATES-1)

- fix: a hosted background save that ends `processing_stage` `failed` or `deleted` (receipt contract 1.2) resolves to a `SaveReceipt` from `create()`, `ingest()`, `getStatus()` and `awaitReceipt()`. Before, they rejected with `UnsupportedReceiptError` `unsupported_state`. `failed` has `outcome` `failed` and `error.code` `extraction_failed`; it is not a completed save.
- A receipt that breaks the contract's conditions for these states or for a queued save, or carries a 1.2 value on 1.1 (including a queued 1.1 receipt with a `reason`), rejects with `unsupported_state`; `field` names what broke.
- test: `tests/unit/api/SaveReceipt.test.js`, `tests/unit/api/receiptBackgroundFixtures.json`.

## Unreleased - The delete answer can say why a decision's note stays (BUG-DASH-DECISION-ROWS-DOUBLED-1)

- feat(types): `MemoryDeleteResult` has the optional field `source_note_kept`: `other_author`, `still_used`, `no_right` or `not_checked`. The service sends it only when a decision was deleted and the note it was made from stays. `memories.delete()` itself is unchanged.
## Unreleased - Read one review by id (REVIEW-SINGLE-READ-1, 2026-12-22)

- feat: `ReasoningAPI.getReview(reviewId)` reads `GET /memory/reasoning/reviews/{review_id}`: the row `listReviews` shows, or a 404.
- types: `types/gen/api/ReasoningAPI.d.ts` regenerated with `node scripts/build-types.mjs`.
- test: `tests/unit/api/NewDomainAPIs.test.js`.
## Unreleased - Choose what an export writes and what an import takes (EXPORT-IMPORT-FILTERS-1)

- feat: `exportOkf({ filters })` and `importOkf(archive, { filters })` take the same filter object: `kinds`, `from_date`, `to_date`, `date_field`, `tags`, `sources`, `note_ids`, `withheld_fields` and `leave_out`. Without it nothing changes: the export is the full copy and the import takes the whole file.
- An empty list rejects before any call, because it would have asked for the full copy. A filter name the server does not know rejects with the server's 422.
- Needs a service that carries EXPORT-IMPORT-FILTERS-1. An older one ignores the filters and answers with the full copy.
- test: `tests/unit/api/OkfPortability.test.js`, `tests/types/consumer.ts`.

## Unreleased - The scoped validity golden rows run in the release's real-use run (SDK-JS-2-0-28-PUBLISH)

- test: the golden rows that need a live service moved from `tests/unit/api/ScopedValidity.test.js` to `tests/integration/ScopedValidity.realuse.test.js`. The release's real-use run runs them and needs every row green. Before, a plain local `npm test` was red without a service.
- test: a `*.realuse.test.*` file runs only when the command names it, so `npm test` leaves it out (`vite.config.js`). Named without a service, the scoped validity file fails and says what is missing. It has no skipped row any more (OPS-LAND-SERVICE-BACKED-WEB-TESTS-1).
- test: `ApiKeyWorkspace.realuse.test.js` and `WorkflowAPI.realuse.test.js` the same way.
- test: G12 expects the service's refusal (`DecisionHistoryProtectedError`, 409) of a general edit of a decision's go-live dates. The service refuses it since DECISION-DOOR-1. No change of the SDK.

## Unreleased - Work checkpoints (CONTINUITY-SDK-1)

- feat: `memories.saveCheckpoint(body)`, `getLatestCheckpoint({ thread, planId })`, `listCheckpoints({ thread, limit })` and `getCheckpoint(checkpointId)` call the `/memory/checkpoints` routes. A saved checkpoint holds the progress, what blocks it and one next action. When nothing was saved the answer is `state: "none"`.
- A refusal is an `APIError`. Its `detail.detail.code` names the cause.
- fix (CONTINUITY-PILOT-WAVE-1): an empty `thread` or `plan_id` rejects with `APIError` 400 `checkpoint_invalid` and the field name before any request, instead of selecting other work. Leaving it out works as before. `saveCheckpoint` rejects with `UnsupportedReceiptError`, code `write_outcome_unknown`, when the answer names no stored checkpoint: look at the thread before saving again.
- test: `tests/checkpoints.test.js`.

## Unreleased - Logout ends the session on the server, and a page that knows of another person leaves that session alone (BUG-SDK-JS-RELEASE-REVIEW-2028-1)

- **Behaviour change since 2.0.23:** `logout()` now also ends the session on the server for a cookie client that names no `endpoints.logout`. In 2.0.23 such a logout only forgot the session in the browser, and the session stayed usable on the server until it expired. `endpoints.logout: null` keeps the old, local-only sign-out.
- **Known case, two people in one browser:** when a second person signs in in another tab and the first page has not noticed it yet, a logout in the first page can sign the second person out. No data is shown or lost, and that person signs in again. For the default logout address this is new since 2.0.23, because 2.0.23 sent nothing. The service fix is BUG-AUTH-LOGOUT-NOT-BOUND-TO-PERSON-1.
- fix(security): `logout()` in a page that knows that the browser's session now belongs to another person, or to the same person in another tenant, signs out in this page only, also when the page was signed out already. Before, it sent the logout with the other person's cookies, ended their session and removed what their tab had stored. Now what they stored stays untouched, their tabs get no sign-out signal, and the page stays stopped until someone signs in there. The next logout after that sign-in goes to the server as usual.
- If such a page still holds a readable access or refresh token of its own person, that token alone is used to revoke that person's session. The cookies are left out of the request.
- fix(security): after a refused access token, `logout()` asks `/auth/me` whose cookies are left before it signs out with the cookies alone. Its own person: as before. Nobody: it goes on to the renewal, as before. Another person: signed out in this page only, and `logout()` resolves.
- **Behaviour change:** when `/auth/me` does not say whose cookies are left (an error, no answer, no user or no tenant in the answer, or a page that does not know its own user and tenant), `logout()` rejects with `detail: 'logout_failed'` and the page stays signed in, because this person's own session may still be live. Call it again to retry. This only concerns a logout whose own token or cookies were refused. An own backend for the SDK needs `/auth/me` with `id` and `tenant_id` for it.
- A session check that failed or got no answer is not another person: the logout goes to the server as before.
- The renewal inside `logout()` sends a stored refresh token without the cookies.
- Known limits: a page that has not noticed the change yet still sends its first logout with the cookies, and that can end the other person's session. This holds for a cookie page without a token, and for a page whose own token is still valid, where the answer clears the shared cookies. The question to `/auth/me` and the logout after it are two requests: when someone else signs in in another tab between them, the logout still ends that person's session. Closing this needs a change in the service (BUG-AUTH-LOGOUT-NOT-BOUND-TO-PERSON-1). When the sign-ins of two people are mixed in one browser's storage, a logout can still miss an unreadable token, and the clean-up can still drop one (BUG-SDK-JS-MIXED-STORAGE-LOGOUT-1).
- **Behaviour change:** while such a page still holds an access or refresh token whose owner cannot be told (an unreadable one, or one without a tenant), `logout()` rejects with `detail: 'logout_failed'`, sends no such token and nothing with the shared cookies, and the page keeps its state and token. This also holds while the check of who is signed in is still running. That token may be this person's and live, so calling again does not help: `clearLocalAuth({ reason: 'user' })` is the way out. It forgets the sign-in on this device only, the token stays valid on the server until it expires. A page without a token still resolves, a token that names the other person is left alone, and an access token the server just refused does not count.
- fix(security): the clean-up of such a page judges every entry of `sessionStorage` and `localStorage` by itself, the old key names included. Before, it looked at one of the two and cleared both, so a page on `sessionStorage` could remove the sign-in another person's tab keeps in `localStorage`. What stays is neither removed nor moved to a new key name, so their tabs get no storage event.
- types: `types/gen` regenerated. No change of the public API.
- test: `tests/unit/auth/refreshOtherUser.test.js` and `tests/unit/auth/logout.test.js`. In `tests/unit/fetch/keepsIdentity.test.js` the stub now also answers the logout's own `/auth/me`.

## Unreleased - Delete results and the create `wait` option are typed (BUG-SDK-JS-RELEASE-REVIEW-2028-1)

- fix(types): `MemoryAPI.delete` is declared `delete(id: any): Promise<any>` again, as in 2.0.23, so code that reads `status`, `item_id` or the erasure fields compiles. New exported type `MemoryDeleteResult` for callers who want those fields checked. No runtime change.
- fix(types): `MemoryCreateParams` has `wait?: 'stored' | 'extracted'`, the same values as `MemoryAPI.create`.
- types: `types/gen` regenerated with `node scripts/build-types.mjs`. No other declaration went from `any` to `Object` since 2.0.23.
- test: `tests/types/compat/upgrade-delete.ts` (a 2.0.23 consumer) and typed cases in `tests/types/consumer.ts`.

## Unreleased - Installing a pack can bring the packs it builds on (PACKS-BUILDS-ON-1)

- feat: `OntologyAPI.installPack(pack, { bundle, expectedPlan })`. Both are sent only when given.
- types: `types/gen/api/OntologyAPI.d.ts` regenerated with `node scripts/build-types.mjs`.
- test: `tests/ontology-packs.test.js`.
## Unreleased - A renewed sign-in belongs to the same person (BUG-SDK-REFRESH-INSTALLS-OTHER-USER-1)

- fix(security): two tabs of one browser share the cookies and the stored refresh token. When another person, or the same person in another tenant, signed in in the second tab, a renewal in the first tab was answered with that session, and the first page kept showing one person while it sent as the other. The SDK now compares a renewed token with the person and tenant of the page before it is stored, published or used. A foreign one is dropped and every waiting request ends as an `AbortError` with `detail: 'account_changed'`.
- The page then asks `/auth/me` who is signed in, and sends no other application request until that is answered (calls to `/auth/*` and to addresses outside the API are not held back). Still the same person: it goes on. Anything else, no answer included: it is signed out in this page only. `logout` is not called, the other tab stays signed in, and what that tab stored is kept. After such a sign-out `createAuthFetch`, the interceptor and `BaseAPI` send no application request until someone is signed in in this page. `bootstrapSession()` takes on the session of the cookies as a whole.
- fix(security): a stored refresh token that names another person is not spent. A cookie client renews with its cookie alone instead.
- fix(security): the renewal inside `logout()` never uses or ends another person's session, and a session check that finds another person stops later sends in the same way.
- A token that names nobody (unreadable) counts as the asking person's, as before. A page that knows no user (first load) renews as before.
- Known limit: a cookie page without any token cannot see that the cookies changed hands until its next renewal or session check. Until then its requests go out with the new person's cookies, as before.
- types: `types/gen` regenerated. No change of the public API.
- test: `tests/unit/auth/refreshOtherUser.test.js` (two clients on one cookie jar and one storage).

## Unreleased - A request is never sent again for another person (BUG-SDK-RESEND-OTHER-USER-1)

- fix(security): after a 401 the SDK sends a request again only when the same person in the same tenant is still signed in. Before, only the workspace was compared, so a request of one person could go out again with the sign-in of another person of that workspace. Such a request now ends as an `AbortError`, as it already did for a changed workspace, with the fixed `detail: 'account_changed'` and the message "Signed out or signed in as someone else, nothing was sent again", so a page can tell it from a cancelled request and show it. Covers `createAuthFetch`, the interceptor and `BaseAPI` (`request`, `getConditional`, `requestBinary`).
- A renewal by the SDK is not another person. A token the app puts in itself counts as the same person only when it names the same user and tenant (`sub`, `tenant_id`). An unreadable one ends the pending request.
- fix: a late answer of an earlier person no longer checks, clears or marks the session of the person signed in now, and it sets or clears a connection notice only when it is known to be the same person. "Refreshing session" is reported under its own key and withdrawn when the request ends.
- fix: a save or stage retry also stops (`SubmitScopeChangedError`) when another person's token is in place before the page shows that person. A progress stream belongs to the person who opened it: once that is not provably the person signed in now it does not reconnect, delivers nothing more, leaves the current session alone and ends through `onError`. This needs the SDK's own auth client in `auth`. With `getHeaders`, or an own `auth` object that does not say who is signed in, the SDK cannot see a change of person, as before: close the stream yourself when the person changes.
- fix: the React recovery layer (`@smartmemory/sdk-js/react/recovery`) no longer counts `account_changed` as a dropped connection, so an uncaught one is not hidden.
- fix: a stream read that breaks without a cancellation rejects with an SDK error instead of the raw error of the transport.
- Known limits: the same person signing in again in the same tenant counts as the same person. Receipt polling (`awaitReceipt`) sends a separate request per poll under the current sign-in, so it is not bound to who started it.
- types: `types/gen` regenerated. No change of the public API.
- test: `tests/unit/fetch/resendOtherUser.test.js`; the FormData replay in `tests/unit/api/BaseAPI.test.js` now renews through the real refresh, as does the second-401 case in `tests/progress.test.ts`. The diagnostics census is green; its allowlist grew by three reviewed entries in `AuthCore.js`.

## Unreleased - The result type of an edit follows `expectedRevision` (BUG-SDK-JS-UPDATE-RECEIPT-TYPE-1)

- fix(types): `MemoryAPI.update` with a string or number `expectedRevision` is typed as resolving to a `SaveReceipt` again, so `const receipt: SaveReceipt = await ...` compiles. Without it the type is the service body or `HeldForReviewResult`, as before. When the option is only known at run time, the type is the union of both. The hosted service refuses `expectedRevision` today with 422 `expected_revision_unsupported`. No runtime change.
- fix(types): a revision typed `any` (`receipt.revision` is) is not typed as a `SaveReceipt`. Check that it is a string or number first, as the README example does. A receipt from the older save path has no revision.
- types: `update` has three plain signatures. Two costs: your own wrapper typed with `ReturnType` of `update` now gets the union of the receipt and the raw or held answer, and a test double that returns only the raw body no longer fits the full type of `update`.
- fix(types): every optional field of `update` (`content`, `metadata`, `properties`, `write_mode`, `idempotencyKey`, `expectedRevision`) accepts an explicit `undefined` again under `exactOptionalPropertyTypes`, and without `strictNullChecks` a `null` or `undefined` revision is not typed as a `SaveReceipt`.
- types: new hand-written `MemoryUpdateFields` in `types/wire.d.ts`, `types/gen` regenerated. `expectedRevision: null` now type-checks (the runtime already treated it as absent).
- test: typed cases in `tests/types/consumer.ts`. The upgrade checkers in `tests/types/compat/` read an overloaded method by its last signature, and the upgrade consumers are also compiled with `exactOptionalPropertyTypes`.
- docs: the README edit example shows both forms.

## Unreleased - Edits that wait for review are recognisable (WS-NOTE-EDIT-REVIEW-SDK-1)

- feat: `MemoryAPI.update` still resolves to the service body as is. When the workspace holds note edits for review (`review.note_edits=review`) and the edit changes the content or memory type, that body is the 202 `{ status: 'held_for_review', review_id, item_id }` and the note is unchanged until a person approves it. New `isHeldForReview(result)` (root export) tests for it (true only with string `item_id` and `review_id`, so a held decision change is false); with the setting unset every answer is unchanged.
- feat: a 503 `review_setting_unavailable` rejects with the new `ReviewSettingUnavailableError` (a subclass of `APIError`, `status` 503, `error_code`, `setting`); nothing was written, retry shortly.
- types: `HeldForReviewResult` in `types/wire.d.ts`; `types/gen` regenerated with `node scripts/build-types.mjs`. Root export count 54 to 56 (the pin said 53 and was already stale).
- test: `tests/unit/api/NoteEditHeldForReview.test.js`; `tests/unit/typesExports.test.js` size 56.

## Unreleased - Company defaults for members, inherited, private workspace handover count (WEB-MGMT-COMPANY-DEFAULTS-1)

- feat: `WorkspaceAPI.getPrivateWorkspaceHandover()` reads `GET /memory/tenant/private-workspace-handover` (signed-in company admin, names only): `{ people: [{ user_id, display_name, private_workspaces }], total }`, how many private workspaces pass to the company admins if a person is removed. Rejects with 403 or 503 `private_handover_count_unavailable`.
- docs: `getWorkspaceSettings` answers carry `inherited` (the value a reset lands on); `getTenantSettings` answers a member read only (`read_only.editable: false`, company-only knobs left out). Contract: smart-memory-docs `docs/features/WS-MGMT-1/workspace-lifecycle-contract.json`.
- types: `types/gen/api/WorkspaceAPI.d.ts` regenerated with `node scripts/build-types.mjs`.
- test: `tests/unit/api/WorkspaceSettings.test.js` (route of the new read).

## Unreleased - Who can open a workspace, and why (WEB-MGMT-ACCESS-REASONS-1)

- feat: `WorkspaceAPI.getPeople(workspaceId)` reads `GET /memory/workspaces/{id}/people` (contract `WorkspacePeople`, smart-memory-docs `docs/features/WEB-MEMBERSHIP-UX-1/workspace-people-contract.json`): the caller's `access_reason`, the teams with access, and each person with their reason, names only. Workspace list and detail answers now also carry `access_reason` (passed through unchanged).
- types: `types/gen/api/WorkspaceAPI.d.ts` regenerated with `node scripts/build-types.mjs`.
- test: `tests/unit/api/WorkspaceAPI.test.js` (path encoding, body, refusal passed through).
- docs (WEB-MGMT-ACCESS-REASONS-1 review 1): `getPeople` answers carry `withheld_people_count`; people and teams the caller may not see have no row.
## Unreleased - Logout really logs out, and useAuthActions().login exists (BUG-SDK-JS-LOGOUT-CSRF-AND-LOGIN-ACTION-1)

- **Behaviour change:** `client.auth.logout()` (and `useAuth().logout` / `useAuthActions().logout`) now rejects with an `APIError` (`detail: 'logout_failed'`, `status` = the HTTP status, 0 when the server could not be reached) when the server refused the logout or did not answer, and keeps the local session so it can be retried. Before, it always resolved and showed "signed out". Success still resolves to nothing. Every caller must handle the rejection and must not redirect as if signed out; `clearLocalAuth({ reason: 'user' })` forgets the session on this device only.
- Logout recovery now keeps local identity and credentials intact on failure and waits for revocation before notifying listeners.
- fix: a cookie logout sends POST, the cookies and the CSRF header together (the CSRF header was dropped, so the service answered 403 and the session stayed live), and uses the client's `fetchFn`.
- fix: a cookie client that does not name `endpoints.logout` now posts to `/auth/logout`, as the README said; before, it only forgot the session locally. `logout: null` keeps a local-only sign-out. A bearer client with no endpoint still signs out locally, now with a warning.
- fix: a stale bearer or an expired access credential no longer hides a live one: the logout is asked again with the cookies alone (since BUG-SDK-JS-RELEASE-REVIEW-2028-1 only when they are this person's), then after one renewal.
- fix: `useAuthActions().login` was `undefined`. `login(currentUrl?)` (also on `useAuth()`) goes to the SSO login page and is safe as `onClick={login}`; outside sso mode it throws the `getLoginUrl()` error.
- fix: a custom `fetchFn` that is the browser's own `fetch` no longer fails with "Illegal invocation" in `BaseAPI` calls.

## Unreleased - Audit declarations (AUDIT-LOG-FU-CLIENT-1)

- types: `types/gen/api/AuditAPI.d.ts` regenerated with `node scripts/build-types.mjs` (the same run also refreshes `abort.d.ts` and `sse.d.ts`, stale on main since the abort-reason fix); `tests/types/consumer.ts` now compiles `client.audit.listEvents` / `errorCode` and fails on a misspelled option.

## Unreleased - A failed save says whether an earlier attempt may be stored (BUG-WEB-SAVE-OUTCOME-IGNORES-EARLIER-UNCERTAIN-ATTEMPT-1)

- An error thrown by a save that gave up now carries `attemptStatuses` (what each attempt saw, 0 = transport loss) and `earlierAttemptMayHaveStored` (true when an earlier attempt got no answer, a timeout or a 5xx). Before, only the last error survived, so transport loss followed by 429s read as a plain refusal. The scoped 409 and stage-chain mappings keep both fields.

## Unreleased - PLAT-NODE24-SWITCH-1 (2026-12-16)

- Tooling: JavaScript toolchain moves from Node 22 to Node 24 (`.nvmrc`, CI `setup-node`, `engines.node` where it named 22). Tests, builds and lint run clean on 24 in the trial (PLAT-NODE24-TRIAL-1).

## Unreleased - Install one domain pack into a workspace (ONTO-PACKS-INSTALL-1)

- docs (r2): `installPack` no longer says a refusal writes nothing. A refusal or repeat changes no pack state and adds no `pack_installed` event; where workspace auditing applies, an install that reaches the audited write door (a denied edit-grant install, a repeat) is recorded as a workspace attempt; a preview writes neither. Only `types/gen/api/OntologyAPI.d.ts` regenerated.
- feat: `ontology.installPack(pack, { dryRun, expectedPackId, expectedPackVersion })` posts to `/memory/ontology/packs/install` and `ontology.listInstalledPacks()` reads `/memory/ontology/packs` (contract `smart-memory-docs/docs/features/ONTO-PACKS-INSTALL-1/install-contract.json`). Both routes exist only while the service's `packs_install` switch is on (default off, 404 otherwise). Admins of the workspace only; refusals reject with an `APIError` carrying the status and the `{detail: {code, reasons}}` body. The expected id and version go together; the service refuses a half pair.
- fix (r1): the TypeScript declarations (`types/gen/api/OntologyAPI.d.ts`) now carry both methods; `installed_by` and `installed_at` are nullable (records written before the installer kept them); the doc lists the refusal codes and the two 403 answers (view only: plain `detail` string from the workspace permission check; edit without admin: `not_admin`).
- test: `tests/ontology-packs.test.js`.
- note: `types/gen/api/OntologyAPI.d.ts` is not regenerated in this change (outside the unit's file list); `node scripts/build-types.mjs` owes it, next to three files already stale on the base (`abort`, `sse`, `AuditAPI`).

## Unreleased - OPS-CI-NODE-22-1 (2026-12-15)

- CI: CI setup-node reads .nvmrc (22) instead of a pinned Node 20.

## Unreleased - A replace can name a decision already saved (CORE-DECISION-CURRENT-BY-TIME-1)

- feat: `decisions.supersede(id, { reason, replacementId })` (or `replacement_id`) links a decision already saved as the replacement, never rewritten; only `reason` goes with it, any replacement field is a `TypeError` before a request. `new_content` is now optional (exactly one of the two). The service answers 409 `{code}` `same_record`, `replacement_not_current` or `replacement_older`, 404 for an id this workspace cannot read, and `held_for_review` in a propose workspace (the saved decision stays current meanwhile).

## 2.0.28

- Version copied from the smartmemory-core 2.0.28 release (single-source lockstep).

## Unreleased - BUG-SDK-JS-ABORT-REASON-BODY-1

- Cancelling a JSON response, binary download, audit export stream, or ask event stream while its body is being read now preserves the caller’s abort reason, including frozen objects and NaN.

## Unreleased - `client.audit.verify()` (PLAT-AUDIT-VERIFY-MCP-1)

- feat: `client.audit.verify({ itemId, itemLimit = 100, itemOffset = 0, workspaceId })` reads `GET /memory/audit/verify` and returns the body verbatim (item or workspace mode). A 402 (not Enterprise) or 503 throws `APIError` with its code (`client.audit.errorCode(err)`), never a result. Tests: `tests/audit-verify.test.js`. No type line: the SDK's `types/` has no `audit` entries today.

## 2.0.27

- Version copied from the smartmemory-core 2.0.27 release (single-source lockstep).

## Unreleased - each client keeps its own active workspace; an explicit `X-Workspace-Id` is sent unchanged (BUG-SDK-JS-WORKSPACE-SHARED-STORAGE-1, 2026-12-11)

Before, every default-configured client in one browser read and wrote the active workspace through one shared storage key (`smart_memory_workspace_id`), and that value replaced an explicit `X-Workspace-Id` header, so a workspace picked in one tab could redirect another tab's write. Now the active workspace lives in the client only (`setWorkspaceId` / `getWorkspaceId`), two clients or tabs never move each other, and a caller's own `X-Workspace-Id` (headers passed to a request or to `createAuthFetch`) is sent as given; the client's workspace fills it only when absent. `apiKey` clients now default to `storage: 'memory'`. New opt-in `persistWorkspace: true` keeps the workspace picked last as a separately named preference (`smart_memory_workspace_preference`); it becomes active again only through `client.restoreWorkspacePreference()` (cookie sessions: inside `bootstrapSession()`), after `GET /memory/workspaces/{id}` sent for that workspace answers 2xx. A 401, 403 or 404 drops it with a warning; a network error or 5xx keeps it stored and unused. The server default from `/auth/me` never overwrites the stored preference. Fix r1 (review r1 M1, M2): a check answered after a sign-out, a credential change or any workspace pick or clear on that client is dropped unused (a session and selection revision, not value equality), and `bootstrapSession()` with a stored preference never makes the account default active or tells listeners about it while the check runs; if the check fails (refused, network, 5xx) the session is signed in with no active workspace until the app chooses one (`bootstrapSession()` still returns true). A sign-out while `bootstrapSession()` waits makes it return false without applying the old answer. Apps without `persistWorkspace` keep today's bootstrap (server default active and published). Tests: 9 more rows in `tests/workspace-per-client.test.js`. Upgrade note: the old shared key is no longer read (it is still removed on sign-out), so after a reload an app gets the account's default workspace unless it sets `persistWorkspace`. Tests: `tests/workspace-per-client.test.js` (frozen real-use notes 1-3); `tests/unit/auth/TokenManager.test.js` and `tests/unit/fetch/recovery.test.js` updated where they pinned the old shared-key and header-override behaviour. Types: `types/wire.d.ts` (`persistWorkspace`), `types/gen` for `AuthCore`, `TokenManager`, `SmartMemoryClient` only.

## Unreleased - `decisions.supersede` takes `tags` and `domain`; `decisions.getDecisionDependsOn` (BUG-DEC-SUPERSEDE-API-1)

`decisions.supersede(id, { ..., domain, tags })` sends them for the replacement; the answer now also carries `decision_id` (equal to `new_decision_id`), the replacement's fields and `new_decision` (its own `status`, `active`). `decisions.getDecisionDependsOn(id)` reads `GET /memory/decisions/{id}/depends-on` (`depends_on`, `depended_on_by`, `depends_on_links`, `depended_on_by_links`). Test: `tests/decisions-supersede-links.test.js`. Types regenerated for `types/gen/api/DecisionAPI.d.ts` only.

## Unreleased - `memories.delete` documents the erasure fields (BUG-ERASE-DURABLE-CLEANUP-1, 2026-12-10)

JSDoc on `MemoryAPI.delete`: it resolves to the service answer, which now carries `erasure_incomplete`, `erasure_pending` and `cleanup_queued`. No runtime change. Correction: this was called docs only, but it also changed the declaration from `delete(id: any): Promise<any>` to `delete(id: string): Promise<Object>`, which stopped TypeScript code that reads the result from compiling. Put back by BUG-SDK-JS-RELEASE-REVIEW-2028-1.

## Unreleased - `client.audit`, list and export audit events (AUDIT-LOG-SDK-1, 2026-12-09)

`audit.listEvents(workspaceId, { since, until, kinds, actor, result, targetId, cursor, limit })` reads `GET /memory/audit/events` (a page: `events`, `next_cursor`, `retention_days`, `recording_since`; Team and Enterprise, workspace and tenant admins). `audit.exportEvents(workspaceId, { since, until, format = 'jsonl', kinds, actor, result })` reads `GET /memory/audit/events/export` (Enterprise) and returns `{ filename, contentType, lines }`, `lines` an async iterable of lines (CSV header first) that releases the stream when the loop stops. A refusal throws before any line is returned.

The workspace is the one the caller names (sent on that call as `X-Workspace-Id`; the client's current workspace is not changed or added to). Errors throw `APIError`, never an empty answer: 402 `audit_log_plan_required` / `audit_export_enterprise_only` (the detail carries `upgrade_url`), 403 `audit_log_admin_only`, 404 `workspace_not_found`, 422 `audit_query_invalid`; `client.audit.errorCode(error)` reads the code. Tests: `tests/audit.test.js` (request shape; and, with `AUDIT_REALUSE_FILE`, the service on throwaway Postgres, Redis, Mongo and FalkorDB with the audit log running, once per plan).

## Unreleased - `decisions.getSiteRules`, all rules at one site on one date (SITE-RULES-ON-DATE-1, 2026-12-09)

`decisions.getSiteRules(scope, { at, asOf })` reads `GET /memory/decisions/site-rules`: every rule in force at one site on one date in one call, as known now or on `asOf` (`in_force` rows with since when, what each replaced there and the change already scheduled there, plus `starts_later`, `undated`, `unplaced` and `count`). The site is sent once as a JSON `scope`; `at` and `asOf` only when set, a Date as UTC. Refusals carry `code` (`invalid_scope`, `invalid_at_or_scope`). Test: `tests/unit/api/SiteRules.test.js` (recorded response, contract shape). Types regenerated (`types/gen/api/DecisionAPI.d.ts`). `site-rules` is a reserved segment under `/memory/decisions/` (`pathId.RESERVED_SEGMENTS`), so an id spelled `site-rules` is refused before a request instead of reaching the new route.

## Unreleased - `wait` option on `memories.create` and `memories.ingest` (INGEST-BG-SDK-1, 2026-12-09)

`memories.create({ ..., wait })` and `memories.ingest(content, { ..., wait })` take `'stored'` or `'extracted'` (sent only when set). Without it a hosted service answers once the note is stored (`processing_stage: 'stored'`) and reads it with the model in the background; `memories.awaitReceipt(receipt)` polls `GET /memory/status/{run_id}` (now served) to `extracted`. `wait: 'extracted'` holds the call until the model reader is done. A `wait` that is not `'stored'` or `'extracted'`, and `wait: 'extracted'` with `usePipeline: false`, reject with a `TypeError` before a request. Tests: `tests/ingest-bg.test.js` (frozen note B8, real service and extract reader on a local stack; set `INGEST_BG_FILE`). The `legacyNoStatus` bridge is NOT removed in this change (the removal touches files outside this unit's list); see the unit report.

## 2.0.26

- Version copied from the smartmemory-core 2.0.26 release (single-source lockstep).

## 2.0.25

- Version copied from the smartmemory-core 2.0.25 release (single-source lockstep).

## 2.0.24

- Version copied from the smartmemory-core 2.0.24 release (single-source lockstep).

## 2.0.23

- Version copied from the smartmemory-core 2.0.23 release (single-source lockstep).

## Unreleased - approval rules (DECISION-APPROVAL-RULES-1 slice 1, 2026-12-09)

- `client.approvalRules` (`ApprovalRulesAPI`, new): `get()`, `listWaiting({limit, offset})`, `approve(reviewId, {reason})`, `reject(reviewId, {reason})`, one per `/memory/approval-rules` route. A refused approval is a 403 whose `detail.code` is `approval_proposer_cannot_approve` or `approval_admin_required` (show `detail.message` as is); an unknown or another workspace's id is a 404 `approval_not_found`. The rules are set through the workspace settings (`review.hold_types`, `review.approver_role`).
- `approvalRules.get()` also returns `can_change` (review fix r1): true only for a person signed in as themself with the workspace admin grant; enable rule controls only then. A refused approval may also carry `detail.code` `approval_proposer_unknown` (a key proposal whose person is not recorded, under `self_approval=never`).
- `approvalRules.get({ workspaceId })` (review fix r2, M2): reads that workspace's rules for this one call, for a settings page whose workspace is not the one open; the client's current workspace is not changed. Omitted: the current workspace, as before. `BaseAPI.request` takes a private `__workspaceId` option for this (sent as `X-Workspace-Id` on the call and its one 401 retry).

## Unreleased - `decisions.markDecisionRippleReviewed` (DECISION-RIPPLE-ALERT-1 slice 1, 2026-12-06)

- feat (`src/api/DecisionAPI.js`): `markDecisionRippleReviewed(id, note)` posts to `POST /memory/decisions/{id}/ripple-review` and returns the mark (the change it answers, who, when, the note); 404, 409 `nothing_to_review` and 403 stay typed `APIError`s; an invalid id is refused before fetch. Typings regenerated.
- test (`tests/unit/api/RippleReview.test.js`, new).
- fix r1 (review r1 M2, M3): `DecisionEffectsSnapshot.review` and `DecisionMap.review` rows type optional `chainCut?: true` (the source was replaced more than 64 times; a mark cannot settle it); `markDecisionRippleReviewed` documents the 409 `change_unsettled` refusal. History entries stay `Object` (a `ripple_reviewed` entry now carries `answered_change`).

## Unreleased - `workflows`: workflows, placements and moves (SM-WORKFLOW-CLIENTS-1, 2026-12-05)

- feat (`src/api/WorkflowAPI.js`): `client.workflows` with `list`, `create`, `get`, `update`, `listVersions`, `proposeChange`, `accept`, `dismiss`, `archive`, `createPlacement`, `listPlacements`, `getPlacement`, `deletePlacement`, `appendMove`, `listMoves`, `itemPlacements` over the SM-WORKFLOW-SERVICE-1 routes. Bodies and answers keep the contract's snake_case fields. Type in `types/gen/api/WorkflowAPI.d.ts`.
- feat: `history(itemRef)`: every move of an item across the workflows the caller may see, newest first, each with who, when and which workflow; reads every page and the full move list of a truncated placement.
- feat: `{ adminOpen: '<reason>' }` on reads opens another member's private workflow on purpose (`X-Workflow-Admin-Open`, logged by the service); without it such an id is a 404 exactly like an id that does not exist. `errorCode(error)` reads the contract code.
- test: `tests/unit/api/WorkflowAPI.test.js` (every route on the wire, errors), `tests/integration/WorkflowAPI.realuse.test.js` (notes B6 and P1 against a running service; skips with a visible reason without `WF_REALUSE_FILE`).

## Unreleased - `createAPIKey` can bind a key to a workspace (SVC-API-KEY-WORKSPACE-1, 2026-12-05)

- feat (`src/api/AuthAPI.js`): `createAPIKey(name, scopes, expiresInDays, { workspaceId })` sends `workspace_id`; old calls send the same body as before. `listAPIKeys()` rows carry `workspace_id` (`null` = not bound; absent on an older server). Types regenerated.
- test: `tests/unit/api/api-keys-workspace.test.js`.

## 2.0.22

- Version copied from the smartmemory-core 2.0.22 release (single-source lockstep).

## 2.0.21

What changes for a user: `decisions.getDigest({ since, until })` reads the new digest route.

## Unreleased - `decisions.getDigest`: what happened to the team's rules in a window (DECISION-WEEKLY-DIGEST-1, 2026-12-03)

- feat (`src/api/DecisionAPI.js`): `getDigest({ since, until })` reads `GET /memory/decisions/digest`: the rules decided, changed and now in dispute between two times, each with its reason and link, plus `quiet`, `coverage` and `truncated`. A backwards, unreadable or over-long window (over 31 days) is a 400 `invalid_window`. Type in `types/gen/api/DecisionAPI.d.ts`.
- test: `tests/unit/api/DecisionDigest.test.js` (path, both bounds, a Date sent as UTC, the 400 passed through).

## 2.0.20

What changes for a user: `memories.askStream` reads the new streaming Ask route (the notes found first, then the answer's words, then the final answer). The generated type files include it.

## Unreleased - `memories.askStream`: Ask's facts first, then the answer's words (PERF-FIX-ASK-STREAM-1, 2026-12-03)

- feat (`src/api/MemoryAPI.js`): `askStream(question, { limit, reasoning, signal })` reads `POST /memory/ask/stream` and yields `{ event, data }`: `facts` once (before the server calls the model), `answer_delta` (`{ text }`) as the words arrive, then `done`, exactly what `ask` resolves to. Errors are `ask`'s `APIError`: before the first event, or in place of `done` when the stream ends with an `error` event (then drop the facts you showed).
- `src/api/sse.js` `readEvents(response)`: a fetch-body server-sent events reader. `BaseAPI.request` takes an internal `__rawResponse` option that returns the open 2xx response with the same auth, retry and error handling.
- test: `tests/unit/api/AskStream.test.js` (a local HTTP server replays the route's frames in 7-byte chunks, a split multi-byte character included: event order, the request sent, an `error` frame thrown as the JSON route's `APIError`, a 400 before any event).
- fix r1 (pre-land review, the owner's pick (a)): `askStream`'s JSDoc states the server's hide rule: a question already in flight when a workspace is hidden may finish; every question started after the hide is refused. Nothing after the final recheck fails open (an `error`, thrown, never `done`).
- fix (BUG-FACT-MIRROR-FALKOR-418-WRITE-1 step 5, 2026-12-03): `types/gen/api/MemoryAPI.d.ts` and the new `types/gen/api/sse.d.ts` regenerated with `node scripts/build-types.mjs` so the committed declarations carry `askStream` (`tests/types/upgradeCompat.test.js` was red at `02caedf1443f`).

## 2.0.19

- Version copied from the smartmemory-core 2.0.19 release (single-source lockstep).

## 2.0.18

What changes for a user: ask() passes the related decisions and notes lists through (optional in the TypeScript type, so results saved from older servers still type-check), importOkf can ask to carry loosened settings from an export of the same account, and Node callers get TypeScript types for both entries, an optional abort signal and error messages that never carry a credential. The Node caller work below was first written under a 2.0.12 heading that was never published to npm.

## Unreleased - `ask()` documents the related decisions and notes lists (DEMO-1204-ASK-RELATED-LISTS-1, 2026-12-02)

- `MemoryAPI.ask` passes `answer_lead`, `related_decisions` and `related_notes` (`[{id, text}]`) through from the hosted response; JSDoc and `types/gen/api/MemoryAPI.d.ts` describe them. `answer` is unchanged.
- test: `tests/unit/api/AskAPI.test.js`.
- fix r1: `answer_notice` (lines appended to `answer` after composition) is documented and typed.
- fix r2: `answer_lead`, `related_decisions`, `related_notes` and `answer_notice` are optional properties in the `ask()` result type (absent on Lite and older servers), so an older saved result still type-checks; pinned in `tests/types/consumer.ts`.

## Unreleased

- SDK-JS-NODE-CALLER-1 merge with 2.0.17 (2026-12-02): `BaseAPI.getConditional` (the conditional full-graph GET) goes through the diagnostics door like every other request: an already-aborted signal makes no request, the caller's abort reason leaves by identity (`abort(null)` included), a body that cannot be parsed and a transport error are reported without their text. 304 and ETag behaviour are unchanged. The SDK-JS-NODE-CALLER-1 entries under `2.0.12` below were never published as 2.0.12 and ship with the next version.
- IMPORT-CARRY-LOOSENED-SETTINGS-1 (2026-12-02): `importOkf(archive, { carryLoosenedSettings: true })` sends `carry_loosened_settings=true`. The server honours it only for an API key with the `admin:settings` scope importing an export of its own account; otherwise each loosening setting stays named in `settings.not_applied` with the reason. `settings.carry_loosened` reports `{ requested, honoured, why_not }`. Off by default. Test: `tests/unit/api/OkfPortability.test.js`.

- SDK-JS-NODE-CALLER-1 fix r4 (2026-12-01): the diagnostics door reads a thrown value's `name`, `code`, `status` and `cause.code` from property descriptors only, so no getter, `toString` or `Symbol.toPrimitive` of a foreign value ever runs, and a value that changes between reads cannot put a credential into an SDK error (a real `DOMException` is still recognised). The caller's abort reason leaves by identity on every path, `abort(null)` included, and is never mutated. `null` is accepted again for the optional arguments 2.0.11 accepted it for (`memories.feedback`, `memories.supersedeLink`, `ontology.getSnapshot`, `ontology.exportRegistry`, `pipeline.getState`, `procedureMatches.submitFeedback`, `procedureDrift.resolve`), and `decisions.supersede(id, {})` compiles again. The source census parses the code (TypeScript parser) and a new type gate checks that no 2.0.11 parameter got narrower.
- SDK-JS-NODE-CALLER-1 fix r3 (2026-12-01): the root and core declarations are generated from the `src` JSDoc into `types/gen/` (`npm run build:types`, `scripts/build-types.mjs --check`), so a TypeScript app that compiled against 2.0.11 keeps every member and result type it inferred: `setWorkspaceId(null)`, `getWorkspaceId(): string | null`, `createAuthFetch(new AuthCore(...))`, the client as a `RecoveryClient`, `UnsupportedReceiptError.field/value/raw`, `awaitReceipt` `now`/`sleep`/`random`, `exchangeClerkSession` with a synchronous `getToken` and a typed result, `deriveApiBaseUrl(...)` returning `() => string`, and no API member widened to `any`. The policy, request and config types are hand-written in `types/wire.d.ts`. New: static `code` on the three decision errors. Gate: `tests/types/upgradeCompat.test.js` rebuilds 2.0.11 from git and compiles the upgrade consumers against both builds.
- SDK-JS-NODE-CALLER-1 fix r2 (2026-12-01): one diagnostics door (`src/diagnostics.js`) for every console line, transport and body-reader throw and kept service body. A transport error leaves as a fresh `TypeError` (or `AbortError`) naming only its class and code, never its message (an exported `APIError` thrown by a transport included); service bodies, receipt fields and Clerk failures keep their text with every credential the SDK has seen (API key, access, refresh, progress and Clerk tokens) and any `Bearer`/credential-shaped field removed, at any depth. Refresh, session check, logout, progress reconnect and save-retry warnings no longer log the raw error. A source census test fails on any site that skips the door. A caller's abort reason is never mutated (no `idempotencyKey` is attached to it, frozen reasons included). Saves mint their key from `node:crypto` when global Web Crypto is missing. The policy event type follows the service validator (kinds, runners, `resolved_by`, verdict fields, at least one verdict for `guard_transition` and `flow_terminal`).
- SDK-JS-NODE-CALLER-1 (2026-12-01): types and cancellation for the Node/server caller. `types/index.d.ts` (main entry, 53 value exports) and `types/core.d.ts` (core entry, 28) name exactly the values each entry exports, wired into `exports["."].types` and `exports["./core"].types`; a test compares both lists with what Node enumerates. `PolicyAPI` is typed as the `client.policy` instance (`PolicyClient`), not as an importable value. The enforcement event type carries the fields the service requires, and `edges` in its reply is a count. `policy.recordEnforcementEvent(event, { signal })`, `memories.search(query, { signal })` and `memories.create({ ..., signal })` (or `create(params, { signal })`) take an optional `AbortSignal`: an already-aborted call makes no request (checked before a retry key is minted), an abort ends a pending retry wait at once, and the call rejects with the signal's own reason, never an `APIError`. Transport diagnostics, `APIError` messages and `detail` no longer carry the bearer credential. The package `exports` no longer list `development` conditions (they pointed at `src`, which is not published). `engines.node` is `>=18`. Adds the MIT `LICENSE` file to the package `files`.

## 2.0.17

### Every package carries core's version again (OPS-RELEASE-SYNC-VERSIONS-1, 2026-12-01)

- `sync-core.yml` runs again on core's `core-released` dispatch and only commits the version (VERSION, package.json, CHANGELOG heading); the npm publish dispatch it had is removed. New `scripts/check-version.sh` refuses a version that differs from core's; `publish.yml` runs it before publishing (skipped with a warning on a reconciliation override).
- Review fixes: `sync-core.yml` always works on `main` (a run from another branch may only dry-run) and pushes exactly one version commit; `publish.yml` checks a reconciliation override too (it must be a released core version and the ref must carry it).
- New `scripts/check-workflow-triggers.sh`: fails if a deploy or publish workflow has any trigger other than `workflow_dispatch`, or another workflow calls or dispatches one; `sync-core.yml` runs it on `main` before its push.

### Changes
- GRAPH-REFRESH-NOT-FULL-1 (2026-12-01): `GraphAPI.getFullGraph(limit, { conditional })` keeps the last body and its ETag per path and sends `If-None-Match`. On `304 Not Modified` it resolves to the kept body, the same object as last time, so `result === previous` means nothing changed (treat results as read-only). `{ conditional: false }` is a plain GET. New `BaseAPI.getConditional(endpoint, { etag })` resolves `{ notModified, body, etag }`. Test: `tests/unit/api/GraphFullConditional.test.js`.

- BUG-ASK-LIMIT1-SOURCE-NOTE-OUTRANKS-DECISION-1 (2026-12-01): `MemoryAPI.ask` documents `decision.in_force_on` and `decision.rationale`. On a question about one day the decision is the one in force on that day, which may have been replaced since (`status` may be `superseded`); `in_force_on` is absent on any other question. The response is returned unchanged. Test: `tests/unit/api/AskAPI.test.js`.
- UX-EFFECTS-ALL-DECISIONS-VIEW-1 (2026-12-01): `DecisionAPI.getDecisionMap({ limit })` reads `GET /memory/decisions/effects/map`; types `DecisionMap`, `MapInfo`, node `area`, edge kinds `contradicts` and `scoped` (on the new `MapEdge`, so the per-decision edge union of 2.0.11 is unchanged).

## 2.0.11

## 2.0.10

## Unreleased - DECISION-CREATE-CONFLICT-CHECK-ALL-PATHS-1

- `DecisionAPI.create({ conflictChoices })`: the service now checks a new decision against the rules in force. A contradiction throws `DecisionConflictError` (an `APIError`, HTTP 409 `decision_conflict`) and stores nothing. `conflicts` lists the rules, `choices` the answers, `reason` the plain-words message. Call again with `conflictChoices: { [ruleId]: 'replace' | 'keep_both' | 'cancel' }` (or `{ choice: 'keep_both', scope }`) naming exactly the rules listed.

## Unreleased - Decision effects history

- Forward an optional abort signal on standing decision effects reads.
- Allow standing decision effects reads to select a date and include retired rules.

## Unreleased - SDKJS-PUBLISH-WORKFLOW-1

- Fix the npm publish workflow so a release can reach npm: it now builds before it tests, and the two contract suites that read `../smart-memory-docs` and the live-service ScopedValidity golden group skip with a visible reason on the single-repo runner. They run unchanged where their inputs exist.

## 2.0.9

## Unreleased - SAME-ANSWER-U4

- `memory.ask` documents two new response fields from the hosted API: `decision`, the current decision that matches the question (rule, what it replaced, the reason), and `lanes_failed`, the search lanes that failed for the answer.

## Unreleased - DECISION-EFFECTS-GRAPH-1

- Read decision effects, preview a draft, and commit it with per-conflict resolutions through `client.decisions`.
- Add, confirm, or remove a decision dependency. Snapshot types expose suggested edges, affected nodes and the workspace setting.

## 2.0.6

## Unreleased - BUG-DECISION-HISTORY-PAGE-TIE-1 (2026-11-23)

- `decisions.getHistory(id, { limit, cursor, before, asOf })`: new `cursor` option. Pass the previous page's `next_cursor` to walk a history in pages and get every entry exactly once, even when several share one instant. `before` still works but is deprecated (it can skip entries that share an instant with the page's last entry). A cursor the service cannot read, or one taken from another decision, is a 400 `invalid_cursor` on `APIError.code`.

## Unreleased - BUG-SUPERSEDE-ISOLATES-REPLACEMENT-1: typed link rows for neighbors and decision provenance (2026-11-23)

- New JSDoc typedefs `NeighborRow`, `InheritedLink`, `LinkClass` (`src/api/linkTypes.js`, typing only). `MemoryAPI.getNeighbors` and `GraphAPI.getNeighbors` rows carry `link_class`, `inherited`, `inherited_from`, `inherited_depth`; `DecisionAPI.getProvenance` carries `inherited_links`. Contract: `smart-memory-docs/docs/features/BUG-SUPERSEDE-ISOLATES-REPLACEMENT-1/inherited-links-contract.json`. Needs the service change of the same unit.
## Unreleased - BUG-OKF-IMPORT-SLOW-1: background import and export vectors option (2026-11-23)

- `importOkf(archive, { background })` (202 `{ run_id, status, total, deadline_at }`), new `okfImportJob(runId)`, `exportOkf({ vectors })`. The import answer documents `vectors_in_file`, `vectors_reused`, `vectors_refused`, `vectors_sampled`.

## Unreleased - BUG-EXPORT-CLEAR-IMPORT-DUPLICATE-DECISIONS-1: import merges, notes without re-mined decisions (2026-11-23)

- `memories.create({ ..., extractDecisions })`: `false` adds the note with decision extraction off (`POST /memory/add`
  `extract_decisions`). Sent only when set. Used by the web app's older-export import.
- `importOkf` result documents the merge counts: `created`, `merged`, `links_added`, `replacements_restored`,
  `replacements_not_restored` (service `POST /memory/okf/import`).
- Tests: `tests/unit/api/MemoryAPI.test.js` (forwarded when set, omitted when not).

## 2.0.4

## Unreleased - BUG-FAIL-IF-CONFLICTED-SOURCE-DATE-1: a strict read that could not decide throws its own error (2026-11-21)

- New `ConflictCheckUndecidedError` (extends `APIError`, `status` 409, `code` `'conflict_check_undecided'`, `pairs` and `reason` read from the response detail), exported from the package root. `MemoryAPI.search` and `RecallAPI.pack` throw it when `failIfConflicted` is set and two notes share a product-code-like name but give different numbers the checker could not compare. It is not the `recall_conflict` error: no disagreement was proven. It was a plain `APIError` before.
- Under the server setting `conflict_check_unsure: mark` the read succeeds. The marker `{ method, undecided_pairs: [{ item_ids, reason }] }` is returned unchanged as `conflict_check` on the `search` response and `manifest.conflict_check` on the `pack` response. JSDoc says so.
- `ConflictCheckUndecidedError.method`, `.hint` and `.pairsNotChecked` carry core's judge fields from the 409 body unchanged (`null` when the service did not send them). The `recall_conflict` 409 stays a plain `APIError` whose `detail.detail.method` is the body's.
- Tests: `tests/unit/api/ConflictCheckUndecided.test.js` (new, real `AuthCore` and `fetch` against a loopback HTTP server, the service's real response bodies). Needs the service change of the same unit.
## 2.0.3

## Unreleased - DECISION-DOOR-1 shape (b): typed refusal of generic writes to a decision's history (2026-11-19)

- New `DecisionHistoryProtectedError` (extends `APIError`, `status` 409, `code` `'decision_history_protected'`). The service answers it when `MemoryAPI.update`, an edge or link call, or a graph bulk call would change a decision's status, supersession or lifecycle links through a generic write. Nothing is written. Decision history changes only through `DecisionAPI`.
## Unreleased - STUDIO-DECISION-VIEW-1 U5: the three decision reads (2026-11-18)

- `decisions.getHistory(id, { limit, before, asOf })`, `decisions.getSites(id, { at, scopes })` and `decisions.listAutoChanges({ since, status, limit, offset })` read `/memory/decisions/{id}/history`, `/memory/decisions/{id}/sites` and `/memory/decisions/auto-changes`. A refusal is the usual `APIError` (404 unknown decision, 400 `invalid_before`, `invalid_as_of`, `invalid_scope`, `invalid_status`).
- Decision detail examples explain the rollout display label and lifecycle status. Site table documentation covers the 503 response when site history is unavailable.
- `auto-changes` is now a reserved decision id (it is a route name): `decisions.get('auto-changes')` throws `Invalid id` before any request.
- Decision history, sites and automatic change reads expose named service errors on `APIError.code` and `APIError.reason`. Added decision read examples.

## Unreleased - REL-2-0-MAIN-MERGE-1 (2026-11-18)

- `WorkspaceAPI.setSessionWorkspace` / `clearSessionWorkspace` (WS-ROUTING-4, from main `661c665`): PUT and DELETE `/memory/routing/session`, the session routes the 2.0 service serves. Main's routing prefs and explain client (`RoutingAPI`) is not carried: the 2.0 service has no prefs or explain route.

## 2.0.2

- REL-2-0-2-MERGED-TIP-1: `setSupersessionPolicy` JSDoc now says turning the review hold off (`'retire'`, or `null` when the inherited value is retire) needs a workspace owner or admin. Docs only.

## Unreleased - OUTREACH-MARIUS-HITL-SURFACE-1 part 8: an API key can approve a held decision (2026-11-16)

- `workspaces.setReviewApproval` accepts `'person_or_key'` (the service default since part 8: a signed-in person or an API key approves). JSDoc names the three values.

## Unreleased - OUTREACH-MARIUS-HITL-SURFACE-1 part 7: only a person approves by default (2026-11-16)

- Only a person approves a review by default now (service side). New `workspaces.getReviewApproval` and `workspaces.setReviewApproval` (`'person_only'`, `'anyone'` or `null` to inherit, anything else throws before a request).
- `reasoning.listReviews` documents `total`, and a refused settle throws with the service's 403 sentence as the message.

## Unreleased - OUTREACH-MARIUS-HITL-SURFACE-1 part 2: a replacing decision waits for a person in propose mode (2026-11-16)

- `client.decisions.supersede` documents the `held_for_review` answer (`review_id`, `new_decision_id` null) a propose workspace returns. No code change: the response is returned as sent.

## Unreleased - DECISION-RESTORE-ONE-ACTION-1: restore a wrongly retired decision (2026-11-15)

- `DecisionAPI.restore(decisionId, reason)` posts to `/memory/decisions/{decisionId}/restore`.
- Review fix round 1: new `src/api/pathId.js`. Every `DecisionAPI` method that puts a decision id in the path refuses, before any request, an id that could reach another route (`/`, `\\`, `.`, `..`, control characters, a route name such as `search`) and encodes any other id as one path segment.
- `DecisionAPI.restore` doc: the lifecycle notes a decision read returns come from its history, and gain `retired_by` and `retracted_by`.

## Unreleased - CLAIMS-BUILD-20: optional decidedBy and recommendedBy on decisions (2026-11-14)

- `decisions.create` and `decisions.createPending` take `decidedBy` and `recommendedBy` (sent as `decided_by` / `recommended_by`, only when given). `decisions.supersede` documents `decided_by` / `recommended_by` for the replacement (its snake_case body already passes them through). Who decided and who recommended, as the caller states it: caller-supplied, not verified, never used for authorization. The service enforces the 256-character limit (422).
- CLAIMS-20-FIX1: `decisions.supersede` also takes `decidedBy` / `recommendedBy` (snake_case still works). It now rejects a key the service does not accept, which used to be sent and silently ignored, and a field given in both spellings with different values (`TypeError`).

## Unreleased - CLAIMS-BUILD-02: ask returns the ids it cited (2026-11-14)

- Docs (CLAIMS-02-FIX1): the `ask()` JSDoc names both fixed texts: "No stored record matches this question." when nothing matched, "The answer could not be tied to a stored record." when the model cited none of the evidence.
- Docs: `MemoryAPI.ask()` JSDoc names the new response fields `used_evidence_ids` and `grounded`, and `memory_type` and `created_at` on every evidence item. The fixed "No stored record matches this question." answer comes back with `grounded: false` when nothing matches or the model cites no evidence. No request change.

## 2.0.1

Version bump to 2.0.1, every SmartMemory repo reads the same version (REL-2.0-VERSION-BUMP-2.0.1-1).

## Unreleased - WEB-POSTHOG-IDENTIFY-AUDIT-1 (2026-11-10)

- `AnalyticsIdentity` logs one WARNING when it skips identify because posthog-js is not loaded yet (it used to return silently). Tests: identify only after authentication and before a later `captureException`; warn-once on a not-loaded client.

## SVC-2.0-SAVE-KEY-REPLAY-1

- Document hosted save-key replay across add, ingest, document and conversation routes, scoped conflicts, 30-day retention and current-authority checks.

## Unreleased - WS-POLICY-10 B: members create private workspaces (2026-11-09)

- `workspaces.create({ name, teamId?, description })`: `teamId` is optional. Without it (or null) the body carries no `team_id` and the service creates your own private workspace with no Team (WS-POLICY-10 B, OWNER D-0147).

## Unreleased - WS-MGMT-16-FU sdk-js (2026-11-09)

- Added `WorkspaceAPI.getWorkspaceSettings(workspaceId)`, `updateWorkspaceSettings(workspaceId, patch, { ifMatch })`, `getTenantSettings()` and `updateTenantSettings(patch, { ifMatch })` over `GET/PATCH /memory/workspaces/{id}/settings` and `/memory/tenant/settings` (contract `modules.settings`). `patch` is `{ block: { knob: value | null } }`; `If-Match` is sent when `ifMatch` is given. `getSupersessionPolicy` and `setSupersessionPolicy` now run on them, same return shapes.

## Unreleased - BILL-2.0-SPINE-PURGE-DECISION-1 (2026-11-08)

- Docs only: `WorkspaceAPI.delete` now says what happens after the 30-day restore window. Content is erased for good, and the workspace's billing records are kept 7 years for accounting, marked deleted and never shown. No behaviour change in the SDK.

## Unreleased - REL-2.0-VERSION-BUMP-1: version 2.0.0 (2026-11-08)

- Version set to 2.0.0 on the 2.0 branch (`package.json` and `VERSION`). No tag, no publish (D-0138).

## Unreleased - OUTREACH-MARIUS-HITL-SURFACE-1 (2026-11-08)

- Conflict review queue: `ReasoningAPI.listReviews({status, limit, offset})` (`GET /memory/reasoning/reviews`, workspace from auth) and `settleReview(reviewId, {action, reason})` (`POST /memory/reasoning/reviews/{id}/settle`, id URL-encoded, never sends an actor: the server records the authenticated caller). Errors pass through (404 unknown or foreign review, 403, 409 conflicting or stale decision, 422).
- Supersession policy: `WorkspaceAPI.getSupersessionPolicy(workspaceId)` and `setSupersessionPolicy(workspaceId, 'retire'|'propose'|null, {ifMatch})` over the WS-MGMT-16 settings knob `review.supersession`; return `{workspaceId, policy, source, stated, version}`. An unknown policy throws `TypeError` before any request. Contract: smart-memory-docs `docs/features/OUTREACH-MARIUS-HITL-SURFACE-1/review-queue-contract.json`.

## Unreleased - SDK-2.0-STAGE-STORAGE-STRATEGY-FU-1 (2026-11-08)

- `PipelineAPI.runStorage` documents `request.storage_strategy` as `'dual_node'|'single_node'|'memory_only'` (default `dual_node`). The service now answers any other value with a 422 naming them (field is a `Literal` in `smart-memory-common`).

## Unreleased - D-0139 on-top merge resolution

- Preserve complete SDK files while combining non-admitted-route guards with safe retry and scope binding.

- SM-EVIDENCE-TYPE-1 (2026-11-04; service routes on smart-memory-service `wk/SM-EVIDENCE-TYPE-1`): `DecisionAPI.recordEvidence(record)` (`POST /memory/evidence`, a Compose `ev:` record, idempotent on its id), `getEvidence(evidenceId)` (`GET /memory/evidence/{id}`, node id or `ev:` ref, URL-encoded) and `linkDecisionEvidence(decisionId, evidenceId)` (`POST /memory/decisions/{id}/evidence`, confidence unchanged). Tests in `tests/unit/api/DomainAPIs.test.js`.

## Unreleased - RECALL-CONFLICT-FLAG-1 continuation

- Forward failIfConflicted for search and recall packs while preserving response evidence.

- SDK-2.0-RETRY-SAFETY-1: Abort save and stage retries with SubmitScopeChangedError when workspace or auth scope changes, including auth recovery.

# Changelog

## [Unreleased]

- CLIENT-2.0-HOSTED-SURFACE-PARITY-1 fix round 1: add and conversation ingestion make one attempt on ambiguous failures until server key admission exists. Export WriteOutcomeUnknown with the original status, detail, cause and key. Preserve receipt decoding and definite HTTP refusals.

- CLIENT-2.0-HOSTED-SURFACE-PARITY-1: document hosted 2.0.0 status reads as HTTP 404 and expected_revision edits as HTTP 422 expected_revision_unsupported. Remove the ingestion receipt extraction-result promise.
- **SDKJS-2.0-SUMMARY-QUERY-PARAMS-1:** encode summary list filters, paging and delta snapshot IDs in URL query parameters. Omit null and undefined fields and preserve false and zero values. Regression tests exercise the real BaseAPI transport.
- SDKJS-2.0-RECOVERY-DRAFT-BOUNDARY-1: Load the destination session draft on scope changes without copying the previous scope's input. Warn with the storage key and no content when draft storage fails. Show the chunk or auth fallback after the existing 10 second reload timeout if navigation is cancelled, and clear the timer on unmount.

- **SM-SCOPED-VALIDITY-1 U10:** add `businessScope` and `validAt` to memory search and decision reads, `scopeGoLives` to decision creation and both generic and decision replacement forms, and `validFrom` to replacement writes. Date values serialize to UTC ISO strings and nested schedule fields retain the contract's snake_case names. Unset options preserve existing request shapes. Golden SDK tests use the real isolated local service and canonical boundary fixture.

- WEB-2.0-STALE-TAB-VERSION-CHECK-TWIN-1: Additive recovery API: export `installVersionCheck` and `LazyFallback` with parsing and timing helpers, preserving existing exports. Port main d0d974e to 2.0.

- **SM-ASOF-DECISIONS-1:** optional `asOf` (ISO 8601) on `decisions.get(id, { asOf })`, `decisions.getProvenance(id, { asOf })`, `decisions.search(topic, limit, { asOf })`, `decisions.list({ asOf })` (`as_of` also accepted), `policy.getBundle({ asOf })` (the `as_of` query param) and `recall.pack({ asOf })` (the `as_of` body key). Each read answers from the decision state at that instant (status, statement and version live then, never notes added later); the recall manifest lists `dropped_sections` (active plan, anchors have no history). Sent only when set (`null`/`undefined` omitted), so a call without it requests the same URL or body as before. A bad value is the server's 400 `invalid_as_of`. Tests: `tests/unit/api/DecisionAsOf.test.js`.
- **AUTH-ORG-DOMAIN-SSO-1 rescope (c):** new `teams.setMemberReadOnly(teamId, userId, readOnly)` (`PUT /memory/teams/{team_id}/members/{member_user_id}/read-only`, body `{ read_only }`): an organization admin sets or clears another member's read-only flag (session only, never an API key or the caller's own membership; an admin target is 409). The team, member list and permissions responses now carry `read_only`.

- ci, CI-2.0-MANUAL-ONLY-SWEEP-1 (2.0 port of main GH-ACTIONS-MANUAL-1, owner policy 2026-10-29): the Actions workflow triggers on this line are `workflow_dispatch` only (no push or pull_request triggers). Workflow trigger blocks only, no job body change.

- **SDK-JS-401-KEEPS-IDENTITY-1:** a rejected call no longer signs the app out while the cookie session is valid. Every site that cleared local identity on a 401 (`RefreshManager` definitive refresh failure, the second 401 in `fetchWithRecovery`, the SSE 401 in `subscribeProgress`) now goes through `AuthCore.clearIfSessionLost()`, which probes `GET /auth/me` (cookie only in cookie mode) and clears only when it answers 401/403. A 200 keeps the identity (and drops the rejected bearer), a network error, 429 or 5xx keeps it too, and concurrent failures share one probe. `RefreshManager` awaits `onRefreshFailed`. Tests: `tests/unit/fetch/keepsIdentity.test.js` (one row per shape through `BaseAPI` and `createAuthFetch`, red at base), existing clear-auth rows in `recovery.test.js` and `progress.test.ts` now stub `/auth/me` 401.

- **SDK-JS-401-KEEPS-IDENTITY-1 fix round 1 (security review H1, M1-M3):** `clearIfSessionLost()` now keeps identity only for the SAME user in the SAME tenant. A 2xx `/auth/me` is read and compared with the cached user's `id` and with the cached `tenant_id` and active tenant (the user-picked workspace is not compared with the server default). A different user, a different tenant/org, or a body that cannot be bound clears user, stored user, roles, tenant, workspace and the refresh token (`clearLocalAuth`) so the app re-authenticates, instead of adopting the new principal with the old workspace header. The documented identity-gone 404s (`User not found`, `Tenant not found`, `Default team not found`) clear too; other 404s keep identity. The check is bounded by `config.sessionCheckTimeoutMs` (default 10 s, a timeout keeps identity), passes an `AbortSignal` to the transport, is coalesced per session snapshot, and a result that arrives after a refresh, bootstrap, logout or tenant/workspace change is discarded. `fetchWithRecovery` lets an aborted caller stop waiting on the shared refresh or session check without cancelling it for other callers. Tests: `tests/unit/fetch/keepsIdentity.test.js` is one table (23 rows, each through `BaseAPI` and `createAuthFetch`), 11 rows red at the round-0 tip. 2.0 port (SDKJS-2.0-401-KEEPS-IDENTITY-PORT-1): both commits land together, plus main's one line from WEB-SIGNOUT-TOAST-1: a probe that finds a different user or tenant signs out with `reason: 'user'`.

- **SDKJS-2.0-401-KEEPS-IDENTITY-PORT-1 fix F1 (review H1):** a successful `/auth/me` keeps identity only when a non-empty tenant binding exists (cached user tenant or active tenant) and every present binding equals the body's tenant. No binding, or a body without a tenant, now clears all local auth with `reason: 'user'` (before, an empty binding list passed `every()` and kept the old roles and workspace). Two rows in `keepsIdentity.test.js` (no cached or active tenant with another tenant, and with no tenant), red at the previous tip.

- **SDKJS-2.0-RECEIPT-STATUS-SKIP-1 (2.0 branch):** `SaveReceipt` no longer throws a TypeError on an additive hosted body that keeps the old top-level `status` (a getter-only field): the constructor skips `status` and keeps its text as `legacy_status` when the body has none. `.status` stays the receipt's own status. Test row in `SaveReceipt.test.js`.

- **WEB-SIGNOUT-TOAST-FU-1:** `connection.signedOut()` keeps `signOutReason: 'user'` sticky while signed out, so a 401 that lands after a deliberate `logout()` (an in-flight request, an SSE stream, a refresh failure) no longer flips it back to `'expired'` and brings the "Session ended" toast back. Unknown or bare callers while NOT already signed out by the user still default to `'expired'`, an `'expired'` sign-out can still be upgraded to `'user'` (account switch), and `authenticated()` resets as before. Backward compatible. Tests: `tests/unit/auth/signOutReason.test.js` (new sequence table plus one in-flight row, red at base).

- **SVC-LIST-SKIPPED-ROWS-EXPOSE-1:** `MemoryAPI.list()` JSDoc `@returns` gains `skipped_rows?: number` (rows in scope the server could not read, left out of `items` and `total`; a destructive caller must not treat the listing as complete while it is above 0). The response is already returned as sent: `undefined` means an older server, never 0. Test table in `tests/unit/api/MemoryAPI.test.js` (2, 0, missing). No version bump.

- **SDKJS-2.0-RECEIPT-LEGACY-BRIDGE-1 fix round 1 (2.0 branch):** the legacy bridge now reads the real `/memory/ingest` 2xx bodies (sync success with a string `run_id`, content-hash duplicate with `run_id: null` and no `status`) and is opt-in: `decodeReceipt(raw, { legacyBridge: true })`, set only by `memories.create` and `memories.ingest`. Edits (`update` with `expectedRevision`), stage and status reads keep the strict decoder, so a guarded edit rejects with `unsupported_version` again instead of resolving as saved. `status` must be `created|unchanged|replaced`; `held`, `queued`, `error`, `failed`, `success` are refused. A legacy `run_id` is never followed. The legacy receipt's `execution_state` is `running`, not `completed`. Tests: `LegacyReceiptBridge.test.js` row table extended with the service bodies.

- **SDKJS-2.0-RECEIPT-LEGACY-BRIDGE-1 (2.0 branch, temporary bridge):** `decodeReceipt` also reads the legacy add/ingest save body the hosted service still returns (`{id|item_id, status, ...}` with none of `schema_version`, `subject`, `run_id`, `status_url`), recognised by those exact keys. It resolves to a `SaveReceipt` flagged `legacy: true` (`item_id` from `id`/`item_id`, status `stored`, no `run_id`/`status_url`, `legacy_status` keeps the wire text) and logs one `console.warn` per process naming the shape, no values. `memories.awaitReceipt` and `memories.getStatus` on a legacy receipt throw `UnsupportedReceiptError` `legacy_receipt_no_status` instead of inventing a handle. A 1.x receipt decodes exactly as before and every other body without a 1.x `schema_version` is still `unsupported_version`. Delete when SVC-INGEST-WAIT-STATUS-1 lands (`TODO(SVC-INGEST-WAIT-STATUS-1)` in `receipt.js`). Tests: `tests/unit/api/LegacyReceiptBridge.test.js` (one row table).

- **WEB-BLANK-AFTER-IDLE-1:** new subpath `@smartmemory/sdk-js/react/recovery`, the one blank-page recovery module every SmartMemory UI wires with one line. `<RecoveryBoundary app="<name>">` is a top-level error boundary that also installs window hooks once: a stale chunk after a deploy (`vite:preloadError`, a lazy route, or a bare `import()` rejection) reloads the page once, keeping the route, guarded by a 5-minute sessionStorage stamp so it never loops; a second stale chunk inside the window shows "A new version of SmartMemory is available" (card, or a banner over a live app) instead of reloading. An auth error thrown in render takes the same guarded reload (the fresh load re-runs the session bootstrap); a `SessionRefreshError` or dropped stream that escapes as a rejection is logged as handled (optional `onAuthFailure`). Any other render error shows a "Something went wrong" card with Reload instead of an unmounted root. Every recovery logs one `console.warn` line and a PostHog `captureException` (`component: RecoveryBoundary`, `operation`). The chunk logic is lifted unchanged from smart-memory-web `src/lib/chunkReload.js` (WEB-STALE-CHUNK-AFTER-DEPLOY-1). Also `useSessionDraft(key, initial)` for form drafts that should survive the reload. Tests: `tests/react/recovery.test.jsx` (one row table).

- **WEB-SIGNOUT-TOAST-1 (2.0 branch):** the connection snapshot now carries `signOutReason` (`'user'` | `'expired'`, present only while `signed_out`). `connection.signedOut({ reason })` and `auth.clearLocalAuth({ reason })` take it; `auth.logout()` passes `'user'`, every other caller (401, refresh failure, no argument) stays `'expired'`, so a real expiry is never silenced. 2.0 has no `clearIfSessionLost()`, so the different-user branch of that probe does not exist here. Backward compatible. Tests: `tests/unit/auth/signOutReason.test.js` (one row table).

- **REL-CALLERS-JSSDK-FU-BUNDLE-1 (2.0 branch; fixes M1-M4 of the C20261025-sm20-29 review):** the await/retry class of the save transport. (M1) `awaitReceipt` now bounds the in-flight status GET and every backoff sleep by the one monotonic deadline: an internal abort signal is passed to `get`, the read is raced against the deadline for a transport that ignores it, and a timeout resolves the last pending receipt with `client_timed_out: true`; caller cancellation (signal aborted before, during the read or during a sleep) still rejects with `AbortError`, and the timer and listeners are released on every exit. (M2) `MemoryAPI._save` (create, update with `expectedRevision`, ingest, ingestConversation, ingestDocument) and `PipelineAPI._stage` snapshot the whole logical request (`snapshotRequest`, a JSON round trip) before the first send, so transport retries and a token-refresh replay carry identical bytes under one `idempotency_key` even if the caller changes a nested object in flight; `_save` no longer takes a `send` option, it takes `method`. (M3) unchanged successful short polls now step the 250 ms to 5 s backoff (first 250 ms, then doubling, tracked apart from failed reads), and progress resets it. (M4) `PipelineAPI.awaitReceipt`, `chainRequest` and stage submission turn `UnsupportedReceiptError` into `StageChainError` `unsupported_receipt_version` (ST33), keeping `run_id`, `status_url`, `decoder_code`, `field`, `value` and `cause`; `MemoryAPI` receipt errors are unchanged. Tests: new `tests/unit/api/ReceiptTransportClass.test.js` (28 rows, 21 fail on the old code) and `tests/unit/api/probes.mjs` (reviewer probes, defect-confirming assertions kept verbatim, so M1-M4 now exit non-zero); one assertion in `SaveReceipt.test.js` moved from `unsupported_version` to the contract's `unsupported_receipt_version`.

- **REL-CALLERS-JSSDK-1 (2.0 branch, breaking vs a 1.x service):** `memories.create`, `ingest`, `ingestConversation` and `ingestDocument` resolve to a typed `SaveReceipt` (SM2-SAVE-1 receipt, schema 1.x) instead of a bare id or raw JSON: wire fields as sent (`run_id`, `status_url`, `revision`), `receipt.item_id` delegates to `subject.item_id`, `String(receipt)` is `mem_123 (stored)`. A 1.x minor is accepted with unknown fields kept; an unknown major, subject or state throws `UnsupportedReceiptError` (`unsupported_version|unsupported_subject|unsupported_state`) carrying `run_id`/`status_url`, with a WARNING. New `memories.awaitReceipt(receipt, {timeoutMs, holdMs, signal})` and `memories.getStatus(target, {waitMs})`: 30 s monotonic default, held GET (`wait_ms` <= 10000), backoff 250 ms to 5 s, `Retry-After` honored as a minimum, and a timeout RESOLVES with the pending receipt flagged `client_timed_out: true`. Every save and stage submission carries one `idempotency_key` (`sm2_` + UUID v4, or the caller's `idempotencyKey`), retried at most 4 times on transport loss and 408/429/500/502/503/504 with identical bytes. `memories.update(id, updates, {expectedRevision})` sends `expected_revision` and resolves to a receipt; a 409 with an `admission_error` becomes `AdmissionConflictError` (`revision_conflict|idempotency_conflict|retry_key_expired`, `currentRevision`). `PipelineAPI` stage calls return the `stage_job` receipt, add `awaitReceipt` and `chainRequest` (next stage's `run_id` is `result.pipeline_state_run_id`), and throw `StageChainError` (`stage_result_pending|stage_result_expired|stage_result_unavailable|stage_chain_invalid|stage_scope_denied|unsupported_receipt_version`). G129: `procedureCandidates.promote()` no longer has the source-removal option and throws `TypeError` on any unknown option key. `BaseAPI` errors carry `retryAfterMs`. Tests: new `SaveReceipt.test.js`, existing exact-body assertions updated for the key. Migration note: `smart-memory-ops/units/REL-CALLERS-JSSDK-1/migration-note.md`.

- **WS-MGMT-12:** `client.workspaces.get(id)`, `update(id, { name, description })` (PATCH, only the fields passed; neither rejects with a `TypeError` before any request), `delete(id)` (hide, resolves to the 202 body) and `restore(id)`, plus `list({ includeHidden })` (`?include=hidden`). The lifecycle methods are no-op-safe: when the last `list()` response did not advertise `capabilities: ["lifecycle.v1"]` they resolve to `{ supported: false }` and send no request; when no list was fetched yet they fetch it once (one GET) and remember the answer for the life of the `WorkspaceAPI` instance (every `list()` refreshes it). Errors are the usual `APIError` (403, 404, 409, 503). No `SmartMemoryClient` top-level aliases (the workspace methods have none).

- **DEPS-MEDIUM-BATCH-1 (DEPS-SEC-INSTALL-STALE-2):** dev-only, no runtime change. `vitest` `^3.0.0` -> `^4.1.11` (CRITICAL advisory, DEPS-AUDIT-1), `@vitest/coverage-v8` `^3.0.0` -> `^4.1.11`, and `@vitest/browser-preview` `^4.1.11` added as a direct devDependency (vitest >= 4.1 lists it as an optional peer, and npm 10 crashes with `edgesOut` in `npm install` until one is declared). `vite.config.js` needed no change: all 874 tests across 48 files pass on 4.1.12 with the same names as before. `tests/unit/depsSecurityFloor.test.js` gains one row per `@vitest/*` package (declared and installed, or installed-only for transitive ones) plus a completeness row that fails on any installed or declared `@vitest/*` package without a floor. This clears the stale vitest 3.2.4 that `@smartmemory/graph` and sdk-js left hoisted under insights.

- **DEV-ONBOARD-FU-SDKJS-README-ORDER-1 / DEV-ONBOARD-FU-DOCS-DRIFT-1 (README only, no runtime change):** the README now leads Quick Start with API key mode (a server-side example using `apiKey`), adds a three-mode table (API key, SSO, custom) and lists `apiKey` in Configuration, and the stale `**Version:** 0.6.0` header (package.json is 1.5.14) now points at `package.json` instead of repeating a number that drifts. `tests/unit/readmeAuthModes.test.js` pins the order, the modes against `AuthCore.js`, and no hard-coded version (6 rows; the order and version rows fail on the old README).

- **CLIENT-CONN-REUSE-1:** test only, no runtime change. `tests/unit/connReuse.test.js` pins that no request path defeats connection reuse: one row per call-site class (`BaseAPI` GET/POST/binary/form, `AuthCore.logout` and `bootstrapSession`, `RefreshManager.refresh`, `exchangeClerkSession`, `createAuthFetch`, `subscribeProgress`) asserts the request goes to the configured `apiBaseUrl` origin with no `Connection` header, `dispatcher`, `agent` or `keepalive: false`, and a source scan of `src/` fails on any of those. Measured on Node 22 against the public API `/health`: the SDK shares undici's process-wide pool (a fresh `BaseAPI` per call opens no new connection), and undici closes an idle connection after 4 s by default, so Node callers with gaps over 4 s pay a new handshake unless they pass a `fetchFn` built on an undici `Agent` with a longer `keepAliveTimeout`.

- **VEC-CONTRACT-NULLABLE-SAMPLED-1:** the `client.vector.projection()` JSDoc type now says `sampled` is `boolean|null` (null when `total` is withheld). One new null round-trip row in `VectorAPI.test.js`.

- **VEC-CONTRACT-NULLABLE-COUNTS-1:** the `client.vector` JSDoc types now say `query().truncated` is `boolean|null`, `stats().collections[].count` and `missing_count` are `number|null`, and `missing().total` / `projection().total` are null when withheld (core returns null when the store's scope filters do not pin the caller; contract `vector-contract.json`). Bodies are still returned untouched, so no runtime change. Tests: one null round-trip row per figure in `tests/unit/api/VectorAPI.test.js`.

- **WEB-VECTOR-SEARCH-TAB-1 (VEC-TAB-U6):** `client.vector.projection({dims, method, limit, collection, signal})` for `GET /memory/vector/projection` (the Vectors tab map view): the caller's in-scope vectors as 2D/3D coordinates and ids, never an embedding. Unset params are omitted from the query; `limit` is sent as given (server clamps to 2000). Errors use the VectorAPI mapping (404 `VectorNotFoundError`, 501 `VectorUnsupportedError` when umap is not enabled or the backend cannot sample, 503 `VectorSubstrateError`). Tests: request-shape, signal and error rows in `tests/unit/api/VectorAPI.test.js`.

- Test (security, DEPS-SEC-FLOOR-GUARD-CLASS-1): `tests/unit/depsSecurityFloor.test.js` judges a declared range by the lowest version it admits, ordered by full semver precedence (a prerelease sorts below its release), instead of the first numeric triple after stripping the operator. `<6.4.3`, `<=6.4.3`, `^4.1.11-rc.0` and `^4.1.12 || 4.0.18` now fail a stable floor, range syntax the check cannot model fails closed, and installed versions use the same ordering. One row table covers the repros and each grammar form.
- **WEB-LIST-SERVER-PARAMS-1:** `memories.list({ order })` sends `order=asc` or `order=desc` to `GET /memory/list` (the service already accepts it and defaults to ascending), so a caller can page newest first. `null` and `undefined` omit the param and any other value is sent untouched, so the service answers 422 for a value it does not know. Tests: `tests/unit/api/MemoryAPI.test.js` (exact query string per input shape).

- **SVC-LIST-EXCLUDE-ENTITY-1 (part B):** `memories.list({ excludeNodeCategory, q })` for the new `GET /memory/list` filters. `excludeNodeCategory` (array, or one string) is sent as a repeated `exclude_node_category` param, `q` as a case-insensitive substring over content. Both are applied by the service before pagination, so `total` counts the filtered set. `null`/`undefined` omit the param, an empty array sends nothing, and over-limit input (more than 20 categories, `q` over 200 characters) is sent untouched so the service answers 422 rather than anything being truncated. No `order` option: the contract's JS signature does not list one. Tests: `tests/unit/api/MemoryAPI.test.js` (exact query string per input shape). Contract: `GRAPH-API-1l/list-filters-contract.json` 1.1.0.

- **UPGRADE-NUDGES-9:** `client.upgradeNudges` (`UpgradeNudgeAPI`) for the upgrade-banner routes: `next({surface, signal})` (`GET /upgrade-nudges/next?surface=`, `surface` defaults to `'web'`, resolves to `{ nudge: null | {nudge_key, kind, surface, target_tier, audience, anchor, copy, actions} }`) and `shown(nudgeKey)`, `clicked(nudgeKey)`, `dismissed(nudgeKey)` (`POST /upgrade-nudges/{nudge_key}/shown|clicked|dismissed`, each resolves to `{ recorded }`, `false` for an ineligible caller or the kill switch off). Bodies are returned untouched, `nudgeKey` is URL-encoded and a missing or empty key throws before any request. 404 `unknown_nudge_key` and 422 `validation_error` reject as `APIError`. Tests: `tests/unit/api/UpgradeNudgeAPI.test.js` (real `BaseAPI`, fake `fetch`). Service pair: UPGRADE-NUDGES-8 (service `11c04b30277e`).

- **WEB-VECTOR-SEARCH-TAB-1 (VEC-TAB-U4):** `client.vector` (`VectorAPI`) for the read-only `/memory/vector/*` routes: `query({text, embedding, topK, memoryType, originPrefix, collection, includeEmbedding})`, `stats()`, `inspect(itemId, {topK, collection, includeEmbedding})` and `missing({limit, cursor, collection})`. Each takes an optional `signal`. Clamps (`topK` 50 and 20, `limit` 200) and the opaque `cursor` are the server's, passed through unchanged, and only provided options are sent. New exported `APIError` subclasses `VectorNotFoundError` (404), `VectorUnsupportedError` (501) and `VectorSubstrateError` (503), raised by the `vector` methods only. Tests: `tests/unit/api/VectorAPI.test.js` (every route, parameter and contract status through the real `BaseAPI` with a fake `fetch`).

- **DEV-ONBOARD-FU-SCOPED-SEARCH-1:** `memories.search(query, { metadataFilter })` narrows ranked results to items whose stored properties match (e.g. one end customer). Empty or null sends nothing; a non-object throws before any request.
- **DEV-ONBOARD-FU-SCOPED-SEARCH-NEARMISS-1:** `memories.search` now throws before any request on a misspelt filter option (`filters`, `filter`, `metadata_filter`, `metadata_filters`, `metadataFilters`, `where`, `meta_filter`). Unknown options used to be dropped, so the search ran over the whole workspace with no signal. `metadataFilter` must be a plain object (`Object.getPrototypeOf(x) === Object.prototype`): a `Date`, `Map`, array, class instance or primitive throws (a `Date` used to read as `{}` and send nothing). Service pair: `POST /memory/search` answers 422 for the same names.

### Added: `upgrade_prompt_*` product events (UPGRADE-NUDGES-2)

- `src/react/analytics/productEvents.generated.js` regenerated with `scripts/generate-product-events.mjs` from `PLAT-ANALYTICS-1/product-events-contract.json`: `upgrade_prompt_shown`, `upgrade_prompt_clicked` and `upgrade_prompt_dismissed`, each allowing `nudge_key`, `surface`, `target_tier` and `audience`. `captureProductEvent` needs no code change: a `nudge_id` (or any `*_id`, `*_name`, `*_tag` key) is still dropped. New `tests/unit/upgradePromptEvents.test.js` (21 cases, real generated file) pins both.

### Docs: `exportOkf()` needs admin (WS-MGMT-20)

- `exportOkf()` JSDoc: `GET /memory/okf/export` needs workspace admin or tenant admin, any other caller gets a 403.

### Security: vite floor `^6.4.3` (DEPS-SEC-SDK-JS-1)

- `vite` dev dependency `^6.0.0` -> `^6.4.3` (`package.json` line 83), the lowest 6.x that clears the four HIGH advisories in DEPS-AUDIT-1 (6.4.1 was affected). Same major, no call-site change: the only consumer is `vite.config.js` (`build.lib`, `rollupOptions.external`, `test` block), and `vite build` output is unchanged (11 files in `dist/`). New `tests/unit/depsSecurityFloor.test.js` pins the declared floor and the installed version. Lockfile untracked (gitignored), not committed. `vitest` (CRITICAL, 3.x -> 4.1.11) is a major bump held for an owner decision, not in this change.


### Changed: posthog-js latest (DEPS-POSTHOG-LATEST-1)

- `posthog-js` dev dependency and optional peer minimum `^1.313.0` -> `^1.438.12` (`package.json` lines 57 and 80; the `peerDependenciesMeta` optional entry is unchanged). No call-site change: the init options, `posthog-js/react` provider/hook and the explicit capture, identify, register calls were checked against the posthog-js changelog and a real-library probe. Lockfile untracked, not committed.
### Docs: ingest receipt statuses (CORE-CONSOLIDATION-MIN-CONF-1)

- `MemoryAPI.ingest` JSDoc documents the receipt `status` values (`created`, `unchanged`, `replaced`, `held`) and the
  low-confidence outcomes: low extraction is pruned or returned as `created` with `extraction_held`; `held` now comes only
  from a low caller confidence with no measured extraction, or the server's `veto` rollback mode. No behavior change.
### Added: tenant name on the session identity (SVC-AUTH-ME-TENANT-NAME-1)

- `auth.getCurrentUser()` (`GET /auth/me`) now carries `tenant_name`, the display name of the active tenant (`tenant_id`): a string, `null` when the tenant is unnamed, and absent from a server that predates the field. The response is passed through unchanged; the JSDoc on `getCurrentUser` documents it.

### Added: workspace access list (SVC-WORKSPACE-ACCESS-1)

- `workspaces.getAccess(workspaceId)` reads `GET /memory/workspaces/{workspaceId}/access` and resolves to
  `{ workspace_id, teams: [{ team_id, name, permission, team_exists }], users: [{ user_id, permission }] }`.
  A grant whose team was deleted stays listed with `team_exists: false` and `name: null`. Readable by an organization
  admin or a workspace admin, 403 for anyone else in the organization, 404 for an unknown or another organization's id.
  Tests: `tests/unit/api/WorkspaceAPI.test.js` (path encoding, body, refusal passed through).

### Added: billing members and refusal reason (SVC-BILLING-MEMBERS-1)

- `subscriptions.listBillingManagers()` resolves to `{ user_ids, members }` for an organization admin only:
  `members` has one `{ user_id, email, name, is_admin, listed }` entry per current member. Everyone else gets
  `{ user_ids }` with no `members` key. `user_ids` is unchanged.
- `subscriptions.getCurrent()` resolves with `billing_refusal` (`''`, `'api_key'`, `'not_admin'` or `'comp'`) next to
  `can_manage_billing`. Both are the service body passed through, so older SDK users keep working.

### Added — billing roles (SVC-BILLING-ROLE-1)

- `subscriptions.grantBillingManager(userId)` and `subscriptions.revokeBillingManager(userId)`: `PUT` and `DELETE /subscription/billing-managers/{user_id}`.
  An organization admin lets a member of the same organization manage billing, or takes that back. Both resolve to
  `{ user_id, listed }` (`listed` is the explicit list entry, not the effective permission) and are idempotent.
  `subscriptions.getCurrent()` now documents `can_manage_billing` on `GET /subscription/current` (false on internal comp tenants).
- `subscriptions.listBillingManagers()` (SVC-BILLING-ROLE-FU-1): `GET /subscription/billing-managers`, resolves to
  `{ user_ids: [...] }` of the current members an admin let manage billing. Any signed-in member may read it, an API key gets 403.

### Added — dead-code options (CODE-INDEXER-HARDEN-1 U6)

- `codeDeadCode(repo, { includeExported, productionOnly })`: opt-in options, sent as
  `include_exported` / `production_only` only when set (a default call is unchanged).

### Changed — code root disambiguation (CODE-INDEXER-HARDEN-1 U5)

- `codeContext` and `codeDependencies` accept `filePath` and `itemId`. A name that
- U5 post-review fix round: verify file_path and item_id independently through both code context and dependency methods, including an exact name shadowed by a longer dotted suffix. Existing SDK parameters already match the service contract.
  matches several entities rejects with HTTP 409 whose `detail.candidates` lists them.
  `codeIndex` accepts `repoIdentity`; the service refuses (HTTP 422) a repo name owned
  by a different checkout. Index responses carry `embeddings_generated`.

### Fixed — SDK request contracts

- **Breaking (fix):** `codeIndex({ repo, entities, relations, commitHash })` now
  uploads already-parsed code entities with the service's request fields. The
  previous path-based signature always failed service validation.
- Chat-export uploads now pass multipart FormData through the transport with no
  JSON content type. Blob uploads are passed through as well.

### Fixed — document ingestion request contract

- `memories.ingestDocument(source, { sourceType, chunkSize, chunkStrategy,
  reference, context })` now sends only the fields accepted by the service's
  URL ingestion route. Invalid HTTP(S) URL inputs fail before a request.
- The previous `(content, { source, title })` form uses a valid `source` URL with
  a one-time deprecation warning; its content and title are ignored by the service.

### Added — DRY-FRONTEND-1 runtime-resolved API base

- `apiBaseUrl` now also accepts a zero-arg function returning the current base.
  `AuthCore.apiBaseUrl`, `RefreshManager` (per refresh) and `BaseAPI` (per request)
  resolve it on every access, so apps whose base is set at runtime after module
  load (e.g. admin's app-config `apiBase`) keep refresh, logout and trust checks
  on the live value. Passing a string is unchanged.
### Added — DRY-FRONTEND-1 shared API base URL resolver

- New `createApiBaseUrl` factory, exported from the root and the dedicated
  `@smartmemory/sdk-js/apiBaseUrl` subpath. Apps pass their own `import.meta.env`
  (and may inject an origin accessor), so env is evaluated at app runtime — never
  frozen at SDK build time. Supports explicit-URL and same-origin env vars, a dev
  default, production origin fallback, runtime override/reset, and derived
  resolvers that share one runtime override (used by Insights' second base URL).

### Fixed — UI-IDLE-DISCONNECT-1 session and progress recovery

- Refresh cookie sessions through request options with CSRF double-submit headers;
  retain auth on transient refresh failure and share concurrent refresh calls.
- Unify JSON, binary, authenticated-fetch, and interceptor 401 recovery: one refresh
  and retry, definitive sign-out on refresh 401/403 or exhausted request 401.
- Reconnect progress after EOF/transient errors with fresh auth, exact SSE cursors
  or next run sequence, bounded backoff without a retry limit, online/visibility
  resume, and complete close cleanup. Add opt-in finite replay completion.
- Expose `client.connection` / `auth.connection` status subscription with reasons;
  ship recovery declarations for fetch, progress, and connection subpaths.
- Guard in-flight refresh against logout/session changes and request/stream replay
  against workspace changes.
- **Migration required:** `installInterceptor` returns an injectable fetch function
  instead of mutating global fetch/returning an uninstaller. Apps must route their
  transports through it. See README; no app adoption is included here.

### Fixed — CORE-BG-2b progress contract v1.6.0

- Accept `skipped` in the `ProgressEvent.status` type; SSE subscriptions pass skipped evolver events through unchanged.

### Added (2026-09-18) — workspace naming (AUTH-IDENTITY-MODEL-1 Phase 3)

- `getWorkspaceId`/`setWorkspaceId` are now primary on `TokenManager` and the client;
  `getTeamId`/`setTeamId` delegate to them and keep working for one release.
- The storage key moves from `smart_memory_team_id` to `smart_memory_workspace_id`, with the old
  key kept as a legacy alias so **existing browser sessions are read through the legacy path and
  nobody is logged out**. Custom `tokenKeys.team` configurations remain supported.
- `/auth/me` parsing prefers `default_workspace_id` and falls back to `default_team_id`; the server
  sends both during the deprecation window.
- The Clerk exchange helper returns `workspaceId` alongside the existing `teamId`.
- `TeamAPI` addresses real teams, not workspaces, and is unchanged.

### Added: switchable reranker policy (CORE-RERANK-PLUGIN-1)

- `memories.search(query, { reranker })` maps an explicit override to `reranker`
  and omits it when the caller wants server-side policy resolution.

### Changed: CORE-LEXICAL-INDEX-1 consumer cutover
- R-E4: Pin lexical HTTP contract v2 to exact 400/503 detail envelopes and verify consumer error fidelity.

- Use one `lexical` channel with default weight 0.8. Removed channel names fail validation, explicit zero is preserved, and unavailable required lexical search fails without partial success.
- Coordinated service, common, Python, JS, MCP and lite contracts cover migration and recovery. See [migration guidance](https://github.com/smartmemory/smart-memory-docs/blob/main/docs/features/CORE-LEXICAL-INDEX-1/migration.md) and the [canonical contract](https://github.com/smartmemory/smart-memory-docs/blob/main/docs/features/CORE-LEXICAL-INDEX-1/lexical-contract.json).
- Release remains pending maintainer review of measured write cost and final verification. No version bump.

### Fixed (2026-09-10) — decision supersession context

- `DecisionAPI.supersede` documents and forwards optional `rejected_alternatives`, `rationale`,
  and `constraints`; the SDK continues to pass the request object through without lossy remapping.

### Documentation (2026-09-10) — decision belief reads (CORE-DECISION-BELIEF-SURFACE-1)

- `DecisionAPI.get` / `list` / `search` document the three Dempster-Shafer belief reads the service now
  returns: `belief_hold`, `plausibility_hold` and `ignorance`. All three pass through unchanged, so there
  is no code change and no version bump; core's `VERSION` is the release dial.
- The JSDoc states that the reads are evidence-only and independent of the prior scalar `confidence`, and
  that they separate a disputed decision (high `contest`) from one nothing has evidenced yet (high
  `ignorance`), which `stability` cannot do because it reads 0.5 for both.

### Changed (2026-09-09)

- `memory.search()` documents the additive `coverage` envelope field: `complete`, `refill_rounds`, `vector_scope_incomplete` (server candidate-budget completeness, CORE-RECALL-SEMANTICS-1 W1) alongside the existing created-at window note.

### Added (2026-09-08) — rerank evidence (CORE-RERANK-EXPOSE-1)

- Document and lock unmodified rerank evidence passthrough for search responses, including expertise/citation variants. No runtime transform or cutoff.


### Added (2026-09-07) — list grounding policy (PLAT-RETRIEVAL-POLICY-1 slice 1)

- `memories.list({ includeGrounding })` maps explicit `true`/`false` to `include_grounding`.
  Omitted/null inherits workspace then env (default OFF). The response retains the resolved
  `policy.include_grounding` and `policy.source` fields. No SDK version bump.


### Changed (2026-09-06) — `personalize()` and `ground()` document their 501 (CORE-PERSONALIZATION-CONTRACT-1, CORE-GROUND-ROUTE-CONTRACT-1)

- Both methods remain on `MemoryAPI` but state that the endpoint returns HTTP 501 because the
  feature is not implemented server-side.

### Added (2026-09-06) — `since`/`until`, `hopStrategy`, origin context

- `search()` and metadata search forward `since`/`until` as ISO strings or `Date` objects
  (SEARCH-TIME-RANGE-1).
- `hopStrategy` maps to the REST `hop_strategy` parameter (SEARCH-HOP-STRATEGY-SURFACE-1).
- Conversation and document ingestion forward optional origin context
  (CORE-ORIGIN-PROPAGATION-1).


- fix(memory): document the now-enforced list type filter and test combined type/metadata filters with filtered pagination totals.

### Added — `excludeSpeculative` on `search()`

- `search()` accepts `excludeSpeculative`, mapped to `exclude_speculative` and
  sent only when true.

## [1.4.86] - 2026-09-04

### Added (2026-09-04) — `memories.ask()` (DIST-LITE-9)

- `client.memories.ask(question, { limit = 5, reasoning = true })` calls
  `POST /memory/ask` and resolves to `{answer, reasoning, evidence, relations}`.
- `reasoning` is omitted at its default so this SDK, the Python client and the lite
  daemon send an identical body.
- Relation rows carry `source_id` / `target_id`; combine them as
  `${source_id}->${target_id}:${type}` to address the edge in a graph view.
- Rejects rather than resolving to a fallback answer when the server's LLM cannot answer.

### Added (2026-08-22) — `includeArchived` on `search()` (CORE-ARCHIVED-RECALL-1)

- `search()` accepts `includeArchived` (mapped to `include_archived`), sent only
  when true like the other lifecycle flags — which also keeps an older server
  that predates the field from rejecting the request.
- Third sibling of `includeSuperseded` / `includeRetracted`. An archived item is
  one the decay/prune evolvers retired, or the source an episodic-to-semantic
  promotion replaced. It has no replacement and no version chain, so it is not
  covered by either of the other two. Inert under `asOfDate`.
- **The default changed behaviour rather than preserving it.** Before
  CORE-ARCHIVED-RECALL-1 the server read `archived` on no search path at all, so
  archived items came back ranked exactly like live ones. UI that wants to show
  them (an audit or maintenance view) must now pass `includeArchived: true`.


### Added — `client.policy` policy-exchange API (GOV-STRATUM-SEAM-1 P1)

- `client.policy.getBundle({ workflow, domain, statuses })` calls
  `GET /memory/policy/bundle`; status values are encoded as repeatable query
  parameters and default to `active`.
- `client.policy.recordEnforcementEvent(event)` posts the contract event
  unchanged to `POST /memory/policy/events` and returns its idempotency result.

### Added — `importChatExport()` / `chatExportFormats()` (DIST-CHAT-IMPORT-1)

`memory.importChatExport(file, { sourceFormat, maxConversations })` uploads a ChatGPT or
Claude export (a `File`/`Blob` — the vendor `.zip` or its `conversations.json`) as multipart
form data and returns `{ source_format, conversations_imported, conversations_failed,
turns_imported, items_created, warnings }`. `memory.chatExportFormats()` lists both vendors
and how to obtain each export.

**Always check `warnings`.** The import is synchronous and capped at 25 conversations by
default, so a partial import returns 200 with the shortfall named — treating the response as
a plain success silently drops the rest of the archive.


### Changed — recommended wake-up budget ~200 -> ~300 (CORE-TOKEN-ESTIMATOR-UNDERCOUNT-1)

- `client.recall.pack({ preset: 'wakeup' })` guidance updated. The card is
  content-bounded (~70 real tokens); the headroom is for verbose workspaces.

### Added — `client.recall.pack({ preset })` (CORE-RECALL-BUDGET-1 Phase 5)

- `preset: 'wakeup'` returns the L1 session-start card. `null` and `undefined` are treated
  identically and omitted from the wire body, consistent with `query` and `sections`.

### Fixed — `client.recall.pack` threw on `sections: null` (CORE-RECALL-BUDGET-1)

- `null` and `undefined` are now treated identically for both `query` and `sections` and
  omitted from the wire body. `sections: null` previously reached `null.map(...)` and
  threw — and `null` is exactly what a caller gets from `JSON.parse`, a default-valued
  config object, or a spread options object. Omitting also matches the Python SDK and the
  MCP remote backend, so one body shape reaches the route from every client.

### Added — CORE-RECALL-BUDGET-1: budgeted recall pack client surface

- New `RecallAPI` sub-API, attached as `client.recall`. One method,
  `pack({ budgetTokens, query?, sections? })`, POSTs to `/memory/recall/pack`
  and resolves the `RecallPack` object (`{ block, manifest }`). `budgetTokens`
  maps to wire `budget_tokens`; `sections` entries accept either wire-shape
  `cap_tokens` or camelCase `capTokens` and are normalized to `cap_tokens` on
  the wire. `query` and `sections` are omitted from the request body when
  not provided.

### Added — cancellable graph reads

- Every `GraphAPI` read (`getNeighbors`, `getHealth`, `getInferenceRules`,
  `getFullGraph`, `findShortestPath`, `getGroundingStatus`, `getLinks`, and the
  POST-but-read `getEdgesBulk`) accepts an optional `{ signal }` and forwards it
  to `fetch`, so a caller whose results went stale can cancel in flight.
  Writes deliberately take no signal: aborting a mutation stops the client
  reading the response, not the server applying it.
- `BaseAPI.request` / `requestBinary` rethrow `AbortError` untouched instead of
  wrapping it in `APIError(..., 'network_error')`, so a cancellation is not
  reported to users as a network failure. Check `err.name === 'AbortError'`.
- `GraphAPI.getNeighbors` now URL-encodes the item id.

### Added — CORE-MEMTYPE-DECLARE-1 P4: record lifecycle client surface

- `OntologyAPI.migrateTypeInstances(..., { onViolation: 'refuse'|'skip' })`
  supports record schema preflight/skip behavior and returns the additive
  record migration report fields. The default is omitted on the wire so
  existing entity migration requests remain byte-compatible.
- `OntologyAPI.retireType(typeId, reason)` retires this workspace's OWN
  confirmed record class. The server refuses with 400 unless the type resolves
  to the private layer and is kind 'record' — public and pack classes are shared
  vocabulary and are not retirable here.

### Added — CORE-MEMTYPE-DECLARE-1 P1: declare surface

- `OntologyAPI.declareType(name, {kind, propertiesSchema, requiredProperties,
  storageStrategy, storageSearchable, tier, ...})` →
  `POST /memory/ontology/types`. `kind: 'record'` declares a concrete record
  type; items with `memory_type=name` are then accepted by the add and
  structured-ingest surfaces with schema checks (STRICT by default —
  violations refused with a structured 400; server-side kill-switch
  downgrades to WARNING).
- `OntologyAPI.declareRelation(name, {domain, range, cardinality, ...})` →
  `POST /memory/ontology/relations` (declare-only in P1).
- `OntologyAPI.listTypes` gains the `kind` filter.
- `OntologyAPI` is now exported from the `core` entry too (dual-export rule —
  it was index-only).

### Fixed — `MemoryAPI` interpolated caller-supplied item ids into paths RAW

- Ten methods built their URL as `` `/memory/${id}/...` `` with no encoding:
  `get`, `update`, `delete`, `supersede`, `supersedeLink`, `getLineage`,
  `getLinks`, `getNeighbors`, `enrich`, `ground`. All now use
  `encodeURIComponent`, matching `explain()`, which already did — which is what
  marks this as an oversight rather than a convention.
- **Why it matters:** an item id is caller data. `get('a/../../evil')` addressed
  `/memory/a/../../evil` and walked out of the route it was aiming at. Even
  without a hostile caller, any id legitimately containing `/` silently missed
  its item instead of being looked up.
- Transparent to correct callers: FastAPI percent-decodes path params, so an id
  containing `:` or a space reaches the server unchanged.
- Found while pointing `forge/compose` at this SDK — its own client encodes, and
  the mismatch was what stopped it adopting `client.memories.*` for the
  id-addressed routes.
- Regression cover: `tests/unit/api/MemoryAPI.test.js`, one case per method
  (10 of the 11 fail without the fix; `explain` passes either way).

## [1.4.60] - 2026-08-06

### Added (2026-08-05) — SVC-ALLOC-1 sequence client surface

- New `SequenceAPI`, exposed as `client.sequences` and from the package entry
  point: `allocate(name, {floor, count})` and `peek(name)`.
- `allocate()` throws on every non-2xx and never returns a sentinel. There is no
  benign failure for an allocator — a `null` on 503 would let a caller mistake
  coordinator failure for a value.
- `peek()` returns `null` only for a 404. A 503 throws.
- `floor: 0` is sent rather than dropped; it is falsy but meaningful.
- Do not wrap these calls in a lease — that is the point. The lease remains
  required for read-modify-write.

### Added (2026-08-05) — embed control + supersede-link (SVC-EMBED-CONTROL-1, SVC-SUPERSEDE-LINK-1)

- `memory.create()` accepts `embed: true | false`. Sent only when set, so an
  omitted option is byte-identical to the previous request. Valid only with
  `usePipeline: false`; the service answers 400 for the combination.
- New `memory.supersedeLink(id, newItemId, reason?)` relates two records that
  already exist, complementing `supersede()` which creates the replacement.
- Detect supersession by reading `superseded` / `superseded_by` /
  `superseded_at` off the OLD record. The newer record carries no marker by
  design, so never scan for inbound links.

### Added (2026-08-05) — SVC-LEASE-1 lease client surface

- New `LockAPI`, exposed as `client.locks` and from the package entry point:
  `acquire()`, `renew()`, and `release()` wrap the scoped renewable lease routes.
- Recognised ownership conflicts are normal control flow (`null` for acquire/renew,
  `false` for release); validation, quota, coordinator, and network failures raise
  so an unknown coordinator outcome cannot be mistaken for a known one.
- A 409 is control flow only when its `detail.reason` is the one the call models;
  an unexpected reason, or a 409 with no parseable detail, raises.

### Added (2026-08-05) — `includeRetracted` on `search()` (CORE-RETRACTED-RECALL-1)

- `MemoryAPI.search()` gains `includeRetracted` (`include_retracted`), sent only when
  true so unset params stay absent from the body rather than serializing as null.
- Sibling of `includeSuperseded` and not covered by it: a retracted belief was
  withdrawn with no replacement. **Retracted items are hidden by default as of this
  release**; pass `includeRetracted: true` to see them.

## [1.4.59] - 2026-08-04

### Added (2026-08-04) — as-of search + explain (PLAT-AUDITABLE-MEMORY-1 T11)
- `MemoryAPI.search()` gains `asOfDate` (`as_of_date`; string or Date,
  serialized to ISO) and `includeSuperseded` (`include_superseded`) —
  transaction-time travel per the search contract.
- New `MemoryAPI.explain(memoryId)` → `GET /memory/{id}/explain`: the
  single-call audit answer (explain-contract shape). `chain_verified` of
  `null` means nothing to verify, not a tamper warning.

## [1.4.57] - 2026-08-02
Version copied verbatim from `smart-memory-core/VERSION` per the release sync chain — core is the
only dial. The SDK had been lagging at 1.4.53 while core advanced to 1.4.57; this release
resynchronises it. Published manually (org CI is down).

### Added (2026-08-02) — GRAPH-API-1l: metadata filters on `MemoryAPI.list()`
- `list()` accepts `metadataKey` / `metadataValue` for an exact metadata match, mapped to the
  `metadata_key` / `metadata_value` query params. Nested keys use dot syntax (`profile.tier`)
  and are sent unchanged. Omitted from the query string entirely when not supplied — the route
  validates them as a both-or-neither pair, so sending one alone is a 422.
- `total` in the response counts the filtered set, so it drives pagination directly.

### Fixed (2026-08-02) — GRAPH-API-1l: `list()` now URL-encodes its query string
- `list()` built its query string by raw concatenation, so a value containing `&`, `=`, `#`, a
  space, or non-ASCII would have corrupted the request. It now uses `URLSearchParams`, matching
  `searchByMetadata()`. This became load-bearing with user-supplied metadata values, which are
  far more likely to contain reserved characters than a numeric limit or offset.
- The pre-existing quirk where `list({type})` sends a `memory_type` param that `/memory/list`
  does not declare (and therefore ignores) is **deliberately unchanged** — silently altering it
  mid-feature would be a behaviour change nobody asked for.

### Deprecated (2026-08-02) — GRAPH-API-1l: `searchByMetadata()`
- JSDoc `@deprecated` pointing at `list()`. No behaviour change; the two endpoints return
  slightly different item shapes, so migrate deliberately.

### Changed (2026-08-02) — GRAPH-API-1i `retrievedContextIds` option added, then removed same day
- `MemoryAPI.create` briefly accepted a `retrievedContextIds` option. Removed after
  review: provenance travels inside `metadata`, which persists and lifts onto the
  server-side typed field — the dedicated option duplicated that path for zero
  consumers. Net change versus the last release: none.

### Fixed (2026-08-02) — stale `DecisionAPI.findConflicts` assertion
- GRAPH-API-1b gave `findConflicts` a `minContest` param that is always sent
  (`?min_contest=0` by default); its test still asserted the bare URL and had been
  failing since. Assertion corrected and an explicit-value case added.

### Added (2026-08-02) — MAYA-SAID-1
- search_by_metadata gains limit param (route already supported it)

### Added (2026-08-01) — GRAPH-API-1b: graph/decision wrapper parity
- `GraphAPI.bulkUpsert` (batched node+edge upsert) added; `getEdgesBulk` gains
  `includeProperties`; `DecisionAPI.findConflicts` gains `minContest`. All seven
  graph/decision routes now covered by mocked tests.

### Fixed (2026-07-22) — PLAT-ANALYTICS-1 privacy blockers (adversarial review)

Three channels bypassed the product-event allowlist entirely, so the strict payload
posture the feature was built around did not hold in practice.

- **Session replay was recording unmasked text.** The config set top-level `mask_all_text`
  and `mask_all_element_attributes`, but posthog-js reads those only in `autocapture.js`
  and `dead-clicks-autocapture.js` — and autocapture is off. The replay recorder resolves
  masking solely from `session_recording.{maskAllInputs, maskTextSelector, blockSelector}`,
  so rendered memory content, search results, and chat text were serialized into
  `$snapshot` in the clear. Now sets `session_recording.maskTextSelector: '*'`. The
  top-level flags are kept as defense in depth for the autocapture surfaces, which remote
  config can switch on.
- **Exception autocapture bypassed the sanitized seam.** `capture_exceptions: true` hooked
  `window.onerror` and `unhandledrejection` and shipped raw messages, stacks, and
  filenames, never passing through `captureException` (which strips exactly those). An
  error whose message was built from a search query or memory content was sent verbatim.
  Now `false`; explicit capture only.
- **Console output was being recorded into replays.** The production PostHog project
  returns `sessionRecording.consoleLogRecordingEnabled: true` in its remote config, and
  posthog-js resolves the setting as `client ?? server` — so leaving it unset silently
  inherited `true`. Apps log raw payloads while debugging (Maya logs recalled memory
  content), and console capture is not covered by text masking. Now pinned
  `enable_recording_console_log: false` from the client, which takes precedence.
- **Every event carried the full URL including its query string.** PostHog attaches
  `$current_url` / `$referrer` (and `$initial_*` variants) automatically, outside the
  allowlist. Our routes put record identifiers in the query — `/Memories?id=<item_id>`
  and the viewer's `/?run=<run_id>` — so memory and run IDs rode along on every pageview,
  identify, product event, and replay snapshot. Adds a `before_send` hook that strips the
  query string and fragment from every URL-bearing property, recursing into `$set` /
  `$set_once`. An unparseable URL is dropped rather than forwarded.

### Fixed (2026-07-22) — PLAT-ANALYTICS-1 S6 identify/workspace ordering
- `AnalyticsIdentity` now registers the active `workspace_id` super-property *before* calling
  `identify()`. PostHog reads super-properties when it builds the outgoing payload, so the
  previous order let an `$identify` event carry the prior/default workspace during an
  organization switch. Found by the S6 network-level E2E assertion; unit coverage now asserts
  invocation order rather than just that both calls happened.

### Added (2026-07-22) — PLAT-ANALYTICS-1 S2 shared browser analytics
- Added the optional `@smartmemory/sdk-js/react/analytics` subpath with a masked-replay PostHog
  configuration (autocapture off, session replay on with full text/attribute/input masking),
  normalized identity/workspace handling, contract-generated product-event allowlists,
  sanitized exception capture, and synchronous reset.
- React auth state now exposes the active token-manager `workspaceId` to consumers.

### Changed (auto, lockstep) — track product version 1.4.51 (1.4.51)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.50 (1.4.50)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.49 (1.4.49)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.48 (1.4.48)
- Version copied from the smartmemory-core release (single-source lockstep).

### Added (2026-07-13) — MAYA-SELF-1 system teams and supersession
- `TeamAPI.create()` accepts `isSystem`, `TeamAPI.list()` accepts `includeSystem`, and
  `MemoryAPI.supersede()` calls the append-only supersession endpoint. Defaults preserve the existing
  public team list and request shapes.

### Changed (auto, lockstep) — track product version 1.4.47 (1.4.47)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.46 (1.4.46)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.45 (1.4.45)
- Version copied from the smartmemory-core release (single-source lockstep).

### Added (2026-07-09) — ONTO-HITL-CURATE-1 SDK wrappers
- `OntologyAPI` gains wrappers for the ontology curation queue HTTP surface: `listReviewQueue`,
  `approveReviewType`, `rejectReviewType`, `mergeReviewType`, `editPromoteReviewType`,
  `assignReviewer`, `bulkReviewAction`.
- Tests in `tests/unit/api/OntologyCurateAPI.test.js` cover exact queue URLs, params, bodies,
  URL-encoded type ids, and bulk mixed reports.

### Added (2026-07-09) — ontology type/relation read, audit, and migration methods (ONTO-CRUD-1)
- `OntologyAPI` gains 9 methods over the `ontology_crud.py` HTTP surface: `listTypes`,
  `listRelations`, `getType`, `getRelation`, `listAudit`, `getTypeAudit`, `getRelationAudit`,
  `getPackAudit`, `migrateTypeInstances`.
- Tests in `tests/unit/api/OntologyCrudAPI.test.js` cover the happy path for all 9 methods plus
  404/400 error propagation.

### Changed (auto, lockstep) — track product version 1.4.44 (1.4.44)
- Version copied from the smartmemory-core release (single-source lockstep).


### Changed (auto, lockstep) — track product version 1.4.44 (1.4.44)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.43 (1.4.43)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.42 (1.4.42)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.40 (1.4.40)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.39 (1.4.39)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.38 (1.4.38)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.37 (1.4.37)
- Version copied from the smartmemory-core release (single-source lockstep).

### Added (2026-07-03) — subscribeProgress cookie/SSO auth support (FIX-A)
- `SubscribeProgressOptions.useCookieAuth?: boolean` — when `true` and no `token`/`apiKey`
  is provided, `fetchEventSource` is called with `credentials: 'include'` so the browser
  forwards session cookies (SSO environments). Token and apiKey continue to take precedence.
  The SmartMemory service already sets `allow_credentials=true` and enumerates studio origins,
  so credentialed SSE requests are accepted without a service change.
- Unit tests in `tests/unit/progress/subscribeProgress.test.js` (7 assertions).

### Added (2026-07-02) — URL contract tests across the API surface
- Propagated the URL-asserting contract-test pattern (the guard that caught the 2026-07-02
  path-drift 404s) across the remaining API classes: 320 lines of new assertions in
  `tests/unit/api/{MemoryAPI,DomainAPIs,NewDomainAPIs}.test.js` pinning each client method
  to the exact service path + verb (spot-verified against smart-memory-service routes).
  No drift found in the covered methods. Suite: 383 passed.

### Changed (auto, lockstep) — track product version 1.4.36 (1.4.36)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (lockstep) — track smartmemory-core==1.4.33 (1.4.33)
- Version bumped to 1.4.33 to track the unified release line (core: CORE-RELATION-RULER-1 EntityRuler cold-start seed ROM). No SDK API change.

### Added (CORE-LLM-GEMINI-1) — Gemini provider key
- `ProfileAPI.updateLLMKeys()` documents and passes `gemini_key` through to
  `PATCH /auth/llm-keys` (generic pass-through — no signature change). New pass-through
  test in `tests/unit/api/DomainAPIs.test.js` (22/22); README example updated to the
  canonical `*_key` field names.

### Added (ONTO-HITL-CONSUMER-1) — ontology HITL queue methods
- `OntologyAPI.listHitl({status, kind, limit})` → `GET /memory/ontology/hitl` (kind omitted when null);
  `OntologyAPI.resolveHitl(itemId, {action, note})` → `POST /memory/ontology/hitl/{id}/resolve`.
  Tests: `tests/unit/api/OntologyHitlAPI.test.js` (4/4). Codex review clean.

### Changed (auto, lockstep) — track product version 1.4.32 (1.4.32)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.28 (1.4.28)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.27 (1.4.27)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.26 (1.4.26)
- Version copied from the smartmemory-core release (single-source lockstep).

### Changed (auto, lockstep) — track product version 1.4.25 (1.4.25)
- Version copied from the smartmemory-core release (single-source lockstep).


### Added (CORE-GRAPH-CANONICAL-DEDUP-1, 2026-06-03) — `dedupEntities()` (0.6.7)

- **`client.graph.dedupEntities({ dryRun = false, requireStructuralConfirmation = true })`** — POSTs
  `/memory/graph/dedup-entities?dry_run=…&require_structural_confirmation=…`. Opt-in graph-maintenance op
  that collapses same-name cross-extractor entity-node fragments into one node, unblocking ensemble alias
  disambiguation. New `EntityDedupReport` typedef (`merged_clusters / merged_nodes / redirected_edges /
  abstained_clusters / dry_run`). Contract:
  `docs/features/CORE-GRAPH-CANONICAL-DEDUP-1/dedup-entities-contract.json`.

### Added (CORE-GRAPH-ALIAS-DISAMBIG-1, 2026-06-03) — `resolveAliases({ disambiguate })` (0.6.6)

- **`client.graph.resolveAliases({ dryRun = false, disambiguate = false })`** threads the new opt-in
  collision-disambiguation flag (default off) as a query param (`?dry_run=…&disambiguate=…`).
  `AliasResolveReport` gains `disambiguated`. Contract:
  `docs/features/CORE-GRAPH-ALIAS-DISAMBIG-1/disambiguate-contract.json`.

### Added (CORE-GRAPH-ALIAS-RESOLVE-2 B2, 2026-06-02) — `client.graph.resolveAliases({ dryRun })`

- **`client.graph.resolveAliases({ dryRun = false })`** — wraps `POST /memory/graph/resolve-aliases`.
  Merges unambiguous single-token entity aliases ("Hudson") into their multi-token canonical
  ("Rock Hudson") over the caller's workspace graph, abstaining on collisions (>=2 candidates).
  `dry_run` is sent as a **query parameter** (`?dry_run=true`), matching the `/clustering/run`
  precedent — not a JSON body. Returns the `AliasResolveReport` typedef:
  `{ resolved, abstained, redirected_edges, ambiguous, dry_run, workspace_id, user_id }`.
- Tests: 2 new cases in `tests/unit/api/NewDomainAPIs.test.js` (default `dry_run=false` + explicit
  `dryRun: true`), 319/319 green. Contract:
  `smart-memory-docs/docs/features/CORE-GRAPH-ALIAS-RESOLVE-2/resolve-aliases-contract.json`.

### Added (NEURO-1d, 2026-06-02) — `search({ consolidationFirst, includeConsolidated })`

- **`client.memory.search(query, { consolidationFirst: true })`** surfaces a consolidated summary
  above the scattered source memories it consolidates — best for synthesis queries. Opt-in; implies
  `includeConsolidated`. **`includeConsolidated: true`** includes consolidated source memories
  (normally hidden). Both default off → body omits the snake_case keys, so existing callers are
  unchanged on the wire.
- Tests: 3 new cases in `tests/unit/api/MemoryAPI.test.js` (body pass-through + default-omit), 31/31
  green. Contract: `smart-memory-docs/docs/features/CORE-SEARCH-1/search-contract.json`.

### Added (CORE-AGENT-2, 2026-05-24) — `client.agents.getEvaluation()` + `listEvaluationHistory()`

- **`client.agents.getEvaluation(agentId, { dimension, domain })`** — wraps `GET /memory/agents/{agent_id}/evaluation`. Returns `{ evaluation: object | null }`; cold-start returns `{ evaluation: null }` (never throws) per the contract. 404 on cross-tenant / unknown agent.
- **`client.agents.listEvaluationHistory(agentId, { dimension, domain, limit })`** — wraps `GET /memory/agents/{agent_id}/evaluation/history`. Returns a list of historical evaluation rows in supersession order.
- Test harness for `src/api/AgentAPI.js` doesn't yet exist in this repo; new methods are verified by code inspection + sibling pattern matching. Filed as `SDK-JS-AGENTAPI-TESTS` follow-up (see CORE-AGENT-2 report §7).

Source: `smart-memory-docs/docs/features/CORE-AGENT-2/report.md`. Contract: `smart-memory-docs/docs/features/CORE-AGENT-2/evaluation-contract.json`.

### Added (CORE-DECISION-PROVENANCE-LOOKUP-1, 2026-05-23) — `DecisionAPI.list({ provenance_memory_id })`

- **`client.decisions.list(params)`** now documents and accepts `provenance_memory_id` in `params`. The underlying `URLSearchParams` pass-through already supported arbitrary params, so no code change was needed — only a JSDoc update that surfaces the new query semantics: returns only active decisions whose provenance subgraph contains the given memory; existing filters compose in-query; unknown/out-of-scope memory ids return an empty list (never 404).


### Changed (CORE-RECALL-LINEAGE-1 Phase 3, 2026-05-22) — SearchResponse envelope is pass-through

- **`MemoryAPI.search()`** is unchanged at the code level — the SDK is pass-through and the service now returns the unified `{results, group_roots, citations?}` envelope. JSDoc updated to describe the new shape and warn callers who previously indexed the response as a bare array to read `response.results` instead.
- Per-result `lineage_roots: string[]` (always non-empty; canonicals self-reference) and per-envelope `group_roots: Record<string, GroupRootStub>` are now first-class. See `smart-memory-docs/docs/features/CORE-SEARCH-1/search-contract.json` for canonical shapes.
- No new dependency; no API break (the field was previously serialised-but-undeclared in JSDoc).

### Added (RECALL-CITATIONS-1, 2026-05-10)

- **`memoryAPI.search(query, { cite: true })`** opts into the citation-ready response. When `cite: true`, the response is the wrapped `{ results, citations }` envelope; `results` preserves the existing flat-list / typed-dict shape and `citations` is the top-3 array shaped `{ n, item_id, item_type, preview, score, footnote_marker }` per the RECALL-CITATIONS-1 contract. The SDK does no unwrapping — it returns the envelope as-is so callers can render the footnote block directly. Empty result set with `cite: true` returns `citations: []` (never omitted). 2 new unit tests in `tests/unit/api/MemoryAPI.test.js`.

### Changed (CORE-EXPERTISE-1 Phase 4b, 2026-05-08)

- **README gains "Expertise Layer" Domain APIs section.** Shows `client.decisions.create({ rejectedAlternatives, rationale, constraints })` for capture and `client.memories.search(query, { expertise: true })` returning the typed dict for partitioned recall. Links to the canonical 1-pager. No code change.

### Added (CORE-EXPERTISE-1 Phase 4a, 2026-05-08)

- **`MemoryAPI.search(query, { expertise: true })` returns the typed-dict response.** New `expertise` boolean option forwarded as `expertise: true` in the POST body; when set, the service responds with `{ results: { decision: [...], constraint: [...], learned: [...], opinion: [...], reasoning: [...], observation: [...] } }` keyed by expertise memory type. Default behaviour (flat list) unchanged. JSDoc covers the conditional return shape. 2 new unit tests in `tests/unit/api/MemoryAPI.test.js` (passthrough body + omission when not set). Contract: `smart-memory-docs/docs/features/CORE-EXPERTISE-1/expertise-search-contract.json`.

### Added (CORE-EXPERTISE-1 Phase 1, 2026-05-07)

- **`DecisionAPI.create()` accepts `rejectedAlternatives`, `rationale`, `constraints`.** Three new optional camelCase params forwarded to `POST /memory/decisions/create` as snake_case payload keys (`rejected_alternatives`, `rationale`, `constraints`). 1 new unit test in `tests/unit/api/NewDomainAPIs.test.js` plus existing test updated for the new payload shape. Feature folder: `smart-memory-docs/docs/features/CORE-EXPERTISE-1/phase-1-decision-schema/`.

### Added (DIST-OBSIDIAN-1)

- **`new BaseAPI(authCore, { fetchFn })` and `new SmartMemoryClient({ ..., fetchFn })`.** Optional `fetchFn` constructor option to inject a custom fetch-compatible function for environments where the global `fetch` is unavailable or restricted (notably Obsidian, where network calls must go through `requestUrl`). Defaults to global `fetch` when omitted; behavior unchanged for existing callers. Propagates from `SmartMemoryClient` config through to `BaseAPI` so all sub-API HTTP calls use the injected function. New test in `tests/api/BaseAPI.test.js`.

### Changed — BREAKING (SDK-CONSISTENCY-1)

- **`MemoryAPI.feedback(itemIds, outcome, query?)` signature changed.** Previously `feedback(feedback, memoryType = 'semantic')` which posted `{feedback, memory_type}` to a server endpoint that has been removed. The new signature posts `{item_ids, outcome, query?}` to the surviving `POST /memory/feedback` route — bumps `retention_score` on the items and (for `helpful` with multiple IDs) strengthens `CO_RETRIEVED` edges between every pair. The only known caller was the dead `provideFeedback` wrapper in `smart-memory-web` (deleted in the same change set).

### Added (SDK-CONSISTENCY-1)

- **`MemoryAPI.create({ ..., conversationContext })`** parameter added to bring JS parity with the Python SDK's `client.add(..., conversation_context=...)`. Marshalled to `conversation_context` in the request body; omitted when `null`/`undefined`.

### Added

- **CORE-SUMMARY-1: Memory snapshot JS SDK API.** New `SummaryAPI` class wired as `client.summaries.*` on `SmartMemoryClient`: `generate({ windowStart, includeMarkdown })`, `latest()`, `get(snapshotId)`, `getMarkdown(snapshotId)` (graph-only fast path), `list({ isHeartbeat, limit, before })`, `delta({ from, to })`, `delete(snapshotId)`. Read methods return `null` on 404; write methods reject. 11 new Vitest tests in `tests/unit/api/SummaryAPI.test.js`. Contract: `smart-memory-docs/docs/features/CORE-SUMMARY-1/snapshot-contract.json`.

- **CORE-CRUD-UPDATE-1: `MemoryAPI.update(id, updates)` documented for `properties` + `write_mode`.** Method signature is unchanged (it already forwarded an arbitrary `updates` object to `PUT /memory/{id}`). Service now honors the new fields per the contract. JSDoc on `src/api/MemoryAPI.js` updated. Contract: `smart-memory-docs/docs/features/CORE-CRUD-UPDATE-1/update-contract.json`.

- **CORE-MEMORY-DYNAMICS-1 M1a: `MemoryAPI.getWorkingContext(sessionId, query, { k = 20, maxTokens = null, strategy = null } = {})`.** New method posting to `POST /memory/context`. Returns the contract-shape response per `smart-memory-docs/docs/features/CORE-MEMORY-DYNAMICS-1/context-api-contract.json` pass-through. Optional params omitted when `null` *or* `undefined` (parity verified by regression test). Body uses canonical snake_case field names (`session_id`, `max_tokens`) to match the service contract. 5 new Vitest tests (19 total in `MemoryAPI.test.js`). No shim layer — JS SDK never exposed `memoryRecall`.

### Changed

#### Header Rename: X-Team-Id → X-Workspace-Id (SCOPE-WS-1)
- `AuthCore.getAuthHeaders()` now sends `X-Workspace-Id` instead of `X-Team-Id`
- `clerkWeb.js` bootstrapper reads `x-sm-workspace-id` response header (old `x-sm-team-id` removed)
- All frontends using this SDK updated in lockstep; no transition fallback needed

### Added
- **ProcedureDriftAPI (CFS-4)**: Schema drift detection methods
  - `list(params)` — list drift events with filtering (procedure_id, resolved, breaking_only, date range)
  - `get(eventId)` — get drift event detail with full changes
  - `resolve(eventId, note)` — mark drift event as resolved
  - `sweep()` — trigger workspace-wide drift sweep
  - `listSnapshots(procedureId)` — list schema snapshot history
- Registered as `client.procedureDrift` on SmartMemoryClient
- 8 new tests in NewDomainAPIs.test.js (155 total)

## 0.2.0 (2026-02-08)

### Migration Complete

All 4 SmartMemory frontends now use `@smartmemory/sdk-js` for authentication:

| App | Auth Mode | Lines Removed | Pattern |
|-----|-----------|---------------|---------|
| **smart-memory-web** | custom | ~520 | SDK compat layer in api.js, SDK-backed AuthContext |
| **smart-memory-insights** | sso | ~384 | SDK AuthCore in main.jsx fetch interceptor |
| **smart-memory-studio** | sso | ~371 | SDK AuthCore + sdkAuth export for non-React code |
| **maya** | custom | ~143 | SDK AuthCore for auth, MayaAPI kept for chat endpoints |

Total: ~1418 lines of duplicated auth/API code removed across 4 apps.

## 0.1.1 (2026-02-08)

### Added
- **X-Team-Id header**: TokenManager stores team ID separately from tenant ID; AuthCore emits both `X-Workspace-Id` and `X-Team-Id` headers
- **DecisionAPI**: `reinforce()`, `supersede()`, `retract()`, `getProvenance()` methods
- **SmartMemoryClient**: `setTeamId()` / `getTeamId()` convenience methods
- 9 new tests (110 total)

### Fixed
- **SSOManager.storeCallbackTokens()**: accepts both param conventions (`refresh_token`/`refresh`, `team_id`/`team`) for cross-app SSO compatibility

## 0.1.0 (2026-02-08)

### Added
- **AuthCore** with dual-mode authentication: `custom` (email/password login) and `sso` (redirect-based)
- **TokenManager** with localStorage, sessionStorage, and in-memory storage backends, plus storage fallback and custom key support
- **RefreshManager** with single-flight deduplication for concurrent token refreshes
- **SSOManager** for redirect-based authentication with URL validation and callback token storage
- **BaseAPI** with automatic auth headers, 401 refresh-retry logic, and structured error handling
- **SmartMemoryClient** as unified entry point aggregating auth + all 10 domain APIs
- **Domain APIs**: MemoryAPI (23 methods), DecisionAPI (4), GraphAPI (5), TeamAPI (9), ProfileAPI (4), SubscriptionAPI (5), AuthAPI (7), AgentAPI (4), UsageAPI (3), InsightsAPI (4)
- **React bindings**: SmartMemoryProvider, useAuth, useAuthState, useAuthActions, useSmartMemory, AuthWrapper
- **Fetch utilities**: createAuthFetch wrapper and installInterceptor for global fetch interception
- **APIError** class for structured error handling with status codes and detail payloads
- JSDoc types for all public APIs
- 101 unit tests across 13 test files
- Multi-entry build: `@smartmemory/sdk-js`, `@smartmemory/sdk-js/core`, `@smartmemory/sdk-js/react`, `@smartmemory/sdk-js/fetch`
- Bundle size: 5.63 KB gzipped (main entry)
