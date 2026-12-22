// Types for `@smartmemory/sdk-js/core` (SDK-JS-NODE-CALLER-1). The value declarations are generated from the
// `src` JSDoc into `types/gen/` (`scripts/build-types.mjs`), so every class keeps the members and result types a
// 2.0.11 consumer inferred from the JS build (`tests/types/compat/`). The request and reply types are hand-written
// in `./wire.d.ts`. `tests/unit/typesExports.test.js` compares the value exports with what Node enumerates (28 names).

export type {
  FetchFn, SmartMemoryClientConfig, RequestSignalOptions, PolicyEnforcementEvent, PolicyEnforcementEventResult,
  PolicyVerdict, PolicyVerdictSource, MemoryCreateParams, MemorySearchParams, HeldForReviewResult,
  MemoryDeleteResult,
} from './wire.js';

/** Instance type of `client.policy`. The class itself is not a package export. */
export type PolicyClient = import('./gen/api/PolicyAPI.js').PolicyAPI;

export * from './gen/core.js';
