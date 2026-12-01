// Upgrade consumer for the root entry (SDK-JS-NODE-CALLER-1 fix r3, delta M1). Every expression below compiled
// against the 2.0.11 build (JS-only root entry, types inferred). It must compile against the candidate too.
import {
  SmartMemoryClient, AuthCore, MemoryAPI, DecisionAPI, UnsupportedReceiptError, SaveReceipt,
  awaitReceipt, exchangeClerkSession, createApiBaseUrl,
} from '@smartmemory/sdk-js';
import { createAuthFetch } from '@smartmemory/sdk-js/fetch';
import type { RecoveryClient } from '@smartmemory/sdk-js/connection';

type IsAny<T> = 0 extends 1 & T ? true : false;
const config = { apiKey: 'k', apiBaseUrl: 'http://localhost', storage: 'memory' };
const client = new SmartMemoryClient(config);

// Clearing the workspace with null, and the previous result type of the getter.
client.setWorkspaceId(null);
const ws: string | null = client.getWorkspaceId();

// The real auth object drives the trusted fetch, and the client satisfies the recovery interface.
const authFetch: typeof fetch = createAuthFetch(new AuthCore(config));
const recovery: RecoveryClient = client;

// Receipt error fields the constructor assigns.
declare const unsupported: UnsupportedReceiptError;
const field = unsupported.field;
const value = unsupported.value;
const raw = unsupported.raw;

// awaitReceipt accepts its documented clock, sleep and randomness overrides.
declare const receipt: SaveReceipt;
const waited = awaitReceipt(client.memories.api, receipt, {
  timeoutMs: 10, now: () => 0, sleep: async (_ms: number) => {}, random: () => 0.5,
});

// API members keep their inferred types rather than `any`.
const decisionsNotAny: IsAny<typeof client.decisions> = false;
const decisionsIsClass: DecisionAPI = client.decisions;
const askNotAny: IsAny<MemoryAPI['ask']> = false;
const askResultNotAny: IsAny<Awaited<ReturnType<MemoryAPI['ask']>>> = false;
const awaitNotAny: IsAny<MemoryAPI['awaitReceipt']> = false;
const awaitResult: Promise<SaveReceipt> = client.memories.awaitReceipt(receipt);
const memoriesNotAny: IsAny<typeof client.memories> = false;
const graphNotAny: IsAny<typeof client.graph> = false;
const authNotAny: IsAny<typeof client.auth> = false;

// exchangeClerkSession: synchronous getToken, structured result.
async function clerk() {
  const result = await exchangeClerkSession({ apiBaseUrl: 'http://localhost', getToken: () => 'tok' });
  const resultNotAny: IsAny<typeof result> = false;
  const response: Response = result.response;
  const accessToken: string | null = result.accessToken;
  const workspaceId: string | null = result.workspaceId;
  const teamId: string | null = result.teamId;
  return [resultNotAny, response, accessToken, workspaceId, teamId];
}

// createApiBaseUrl: deriveApiBaseUrl returns a zero-argument string resolver.
const bases = createApiBaseUrl({ env: {} });
const derived: () => string = bases.deriveApiBaseUrl({ urlEnvVar: 'VITE_INSIGHTS_URL' });
const derivedNotAny: IsAny<ReturnType<typeof bases.deriveApiBaseUrl>> = false;
const url: string = bases.apiBaseUrl();

void [ws, authFetch, recovery, field, value, raw, waited, decisionsNotAny, decisionsIsClass, askNotAny, askResultNotAny,
  awaitNotAny, awaitResult, memoriesNotAny, graphNotAny, authNotAny, clerk, derived, derivedNotAny, url];
