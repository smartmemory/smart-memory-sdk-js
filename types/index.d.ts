// Types for the main entry `@smartmemory/sdk-js` (SDK-JS-NODE-CALLER-1). The value declarations are generated from
// the `src` JSDoc into `types/gen/` (`scripts/build-types.mjs`); the request and reply types are hand-written in
// `./wire.d.ts`. `tests/unit/typesExports.test.js` compares the value exports with what Node enumerates (56 names).

export type {
  FetchFn, SmartMemoryClientConfig, RequestSignalOptions, PolicyEnforcementEvent, PolicyEnforcementEventResult,
  PolicyVerdict, PolicyVerdictSource, PolicyClient, MemoryCreateParams, MemorySearchParams, HeldForReviewResult,
  MemoryDeleteResult,
} from './core.js';

export * from './gen/index.js';
