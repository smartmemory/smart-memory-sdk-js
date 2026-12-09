// Upgrade consumer for the core entry (SDK-JS-NODE-CALLER-1 fix r3, delta M1). Every expression below compiled
// against the 2.0.11 build (JS-only core entry, types inferred). It must compile against the candidate too.
import {
  SmartMemoryClient, AuthCore, TokenManager, BaseAPI, MemoryAPI, DecisionAPI, UnsupportedReceiptError, SaveReceipt,
  awaitReceipt, decodeReceipt,
} from '@smartmemory/sdk-js/core';
import { createAuthFetch } from '@smartmemory/sdk-js/fetch';
import type { RecoveryClient } from '@smartmemory/sdk-js/connection';

type IsAny<T> = 0 extends 1 & T ? true : false;
const config = { apiKey: 'k', apiBaseUrl: () => 'http://localhost', storage: 'memory' };
const client = new SmartMemoryClient(config);

client.setWorkspaceId(null);
const ws: string | null = client.getWorkspaceId();

const auth = new AuthCore(config);
const authFetch: typeof fetch = createAuthFetch(auth);
const recovery: RecoveryClient = client;
const api = new BaseAPI(auth);
const memories = new MemoryAPI(api);

declare const unsupported: UnsupportedReceiptError;
const field = unsupported.field;
const value = unsupported.value;
const raw = unsupported.raw;

const receipt: SaveReceipt = decodeReceipt({ item_id: 'i', status: 'committed', status_url: '/s' });
const waited = awaitReceipt(api, receipt, { now: () => 0, sleep: async (_ms: number) => {}, random: () => 0.5 });

const decisionsNotAny: IsAny<typeof client.decisions> = false;
const decisionsIsClass: DecisionAPI = client.decisions;
const askNotAny: IsAny<typeof memories.ask> = false;
const askResultNotAny: IsAny<Awaited<ReturnType<MemoryAPI['ask']>>> = false;
const awaitNotAny: IsAny<typeof memories.awaitReceipt> = false;
const awaitResult: Promise<SaveReceipt> = memories.awaitReceipt(receipt);
const authNotAny: IsAny<typeof client.auth> = false;
const tokensNotAny: IsAny<typeof auth.tokenManager> = false;
const tokenManagerClass: TokenManager = auth.tokenManager;

void [ws, authFetch, recovery, field, value, raw, waited, decisionsNotAny, decisionsIsClass, askNotAny, askResultNotAny,
  awaitNotAny, awaitResult, authNotAny, tokensNotAny, tokenManagerClass];
