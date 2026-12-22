/**
 * Retry identity and bounded same-key submission retry (ST14 / G55 / G178).
 *
 * One `idempotency_key` is minted per logical save or public stage submission and sent in the
 * request body, byte-identical on every attempt. The retry sits at this save/stage layer, never in
 * `fetch/recovery.js` (which replays only a 401 after token refresh, with the same serialized request).
 */
import { APIError } from '../errors/APIError.js';
import { AdmissionConflictError, SubmitScopeChangedError } from '../errors/ReceiptErrors.js';
import { admissionErrorOf } from './receipt.js';
import { isCallerReason, sleepUnlessAborted, throwIfAborted } from './abort.js';
import { captureIdentity, compareIdentity } from '../auth/requestIdentity.js';
import * as diag from '../diagnostics.js';

export const MAX_ATTEMPTS = 4;
export const BACKOFF_WINDOWS_MS = Object.freeze([200, 400, 800]);
export const RETRYABLE_STATUS = Object.freeze([408, 429, 500, 502, 503, 504]);
export const GENERATED_KEY_RE = /^sm2_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const CALLER_KEY_RE = /^[A-Za-z0-9._:-]{1,128}$/;

function uuidV4(c = globalThis.crypto) {
  if (typeof c?.randomUUID === 'function') return c.randomUUID().toLowerCase();
  if (typeof c?.getRandomValues === 'function') {
    const b = c.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  // A weak PRNG key would break the never-duplicate guarantee, so refuse instead of degrading.
  throw new Error('No secure random source (crypto.randomUUID / getRandomValues) to mint an idempotency_key');
}

/** `sm2_` + lowercase UUID v4: the exact generated format the service requires of SDK-minted keys. */
export function newIdempotencyKey() {
  return `sm2_${uuidV4()}`;
}

/**
 * Node without global Web Crypto (Node 18, or `--no-experimental-global-webcrypto`): the save path reads
 * `node:crypto`'s `webcrypto` instead. Browsers and Node >= 19 never take this path.
 */
async function nodeWebCrypto() {
  if (typeof globalThis.crypto?.getRandomValues === 'function') return globalThis.crypto;
  if (typeof globalThis.process?.versions?.node !== 'string') return undefined;
  const specifier = 'node:crypto';
  try {
    const mod = await import(/* @vite-ignore */ specifier);
    return mod.webcrypto ?? mod.default?.webcrypto;
  } catch {
    return undefined;
  }
}

/** `resolveIdempotencyKey` for the save path: also mints a key on Node without global Web Crypto. */
export async function resolveIdempotencyKeyForSave(provided) {
  if (provided !== undefined && provided !== null) return resolveIdempotencyKey(provided);
  return `sm2_${uuidV4(await nodeWebCrypto())}`;
}

/** The caller's key when given (1-128 chars of `[A-Za-z0-9._:-]`), else a fresh generated one. */
export function resolveIdempotencyKey(provided) {
  if (provided === undefined || provided === null) return newIdempotencyKey();
  if (typeof provided !== 'string' || !CALLER_KEY_RE.test(provided)) {
    throw new TypeError('idempotencyKey must be 1-128 characters from [A-Za-z0-9._:-]');
  }
  return provided;
}

/** True for transport loss (BaseAPI's `network_error`) and the six retryable statuses. */
export function isRetryable(error) {
  if (!(error instanceof APIError)) return false; // AbortError and programming errors pass through
  if (error.status === 0) return error.detail === 'network_error';
  return RETRYABLE_STATUS.includes(error.status);
}


/**
 * The complete logical request, frozen at its first send (ST14). The copy is what the wire form
 * would carry (a JSON round trip), so a caller changing a nested object while an attempt is in
 * flight can never change a replay under the same `idempotency_key`.
 * @template T
 * @param {T} body
 * @returns {T}
 */
export function snapshotRequest(body) {
  return JSON.parse(JSON.stringify(body));
}

/**
 * Run `send` (one POST/PATCH of an already-built body) with at most four attempts. Retries only
 * transport loss and 408/429/500/502/503/504, after full jitter within 0-200/0-400/0-800 ms, honoring
 * `Retry-After` (`error.retryAfterMs`) as a minimum on 429/503. When that minimum cannot fit the
 * caller's `deadlineMs`, or attempts run out, the last error is thrown with `idempotencyKey`
 * attached so a later explicit retry reuses the same key. Every thrown SDK error also carries
 * `attemptStatuses` (0 = transport loss) and `earlierAttemptMayHaveStored`: true when an earlier
 * attempt got no answer, a timeout or a 5xx, so a final refusal cannot prove the note was not stored. An abort of `signal` ends a pending backoff wait at once and
 * rejects with the signal's own reason (carrying the key too, since an earlier attempt may have been stored). 400/401/403/404/409/422 and a
 * typed `retry_key_expired` are never retried.
 *
 * @param {() => Promise<any>} send
 * @param {{idempotencyKey: string, deadlineMs?: number, signal?: AbortSignal, sleep?: (ms:number, signal?: AbortSignal)=>Promise<void>, random?: ()=>number, now?: ()=>number}} options
 */
export async function submitWithRetry(send, { idempotencyKey, deadlineMs = Infinity, signal, sleep = sleepUnlessAborted, random = Math.random, now = () => globalThis.performance.now() } = {}) {
  const start = now();
  const history = []; // what each attempt saw: 0 = transport loss, else the HTTP status
  let attempt = 1;
  for (;;) {
    try {
      return await send();
    } catch (error) {
      // The caller's own abort reason leaves first, by identity, before `instanceof` or a property read touches it.
      if (isCallerReason(error, signal)) throw error; // diag-door: sdk-made-or-caller-reason
      history.push(attemptStatus(error));
      const fail = (reason) => {
        attachKey(error, idempotencyKey, signal, history);
        diag.warn(`[save] giving up after ${attempt} attempt(s) with key ${idempotencyKey}: ${reason}; reuse the key for an explicit retry`);
        throw error; // diag-door: sdk-made-or-caller-reason
      };
      if (!isRetryable(error)) {
        attachKey(error, idempotencyKey, signal, history);
        throw error; // diag-door: sdk-made-or-caller-reason
      }
      if (attempt >= MAX_ATTEMPTS) fail(`attempts exhausted (${diag.describe(error)})`);
      let delay = random() * BACKOFF_WINDOWS_MS[attempt - 1];
      if ((error.status === 429 || error.status === 503) && Number.isFinite(error.retryAfterMs)) {
        delay = Math.max(delay, error.retryAfterMs);
      }
      if (now() - start + delay > deadlineMs) fail('the retry delay does not fit the caller deadline');
      diag.warn(`[save] attempt ${attempt} failed (${error.status || 'transport loss'}); retrying with the same key in ${Math.round(delay)} ms`);
      try {
        await (signal ? sleep(delay, signal) : sleep(delay));
        throwIfAborted(signal); // a `sleep` that ignores the signal still cannot start another attempt
      } catch (abort) {
        attachKey(abort, idempotencyKey, signal, history, { pending: true });
        throw abort; // diag-door: sdk-made-or-caller-reason
      }
      attempt += 1;
    }
  }
}

/**
 * Attach the key to an SDK-made error so an explicit retry can reuse it. The caller's own abort reason is never
 * touched (identity and contents kept, frozen or not); a caller that cancels passes its own `idempotencyKey` to
 * retry under the same key.
 */
function attachKey(error, idempotencyKey, signal, history = [], { pending = false } = {}) {
  if (!error || typeof error !== 'object') return;
  if (isCallerReason(error, signal)) return;
  if (!Object.isExtensible(error)) return;
  // `history` ends with the attempt this error reports, unless the error came while waiting for the next one.
  const earlier = pending ? history : history.slice(0, -1);
  try {
    error.idempotencyKey = idempotencyKey;
    error.attemptStatuses = [...history];
    error.earlierAttemptMayHaveStored = earlier.some(mayHaveStored);
  } catch { /* a non-writable property keeps the error as is */ }
}

/** 0 for transport loss or anything with no HTTP status, else the status. */
function attemptStatus(error) {
  const status = Number(error?.status);
  return Number.isInteger(status) && status > 0 ? status : 0;
}

/**
 * True when an attempt's answer does not rule out that the server stored it: no answer, a timeout or a 5xx.
 * A 429 is the only retryable status that is a refusal before the save runs.
 */
export function mayHaveStored(status) {
  return status === 0 || status === 408 || status >= 500;
}

/** Copy the attempt history from the error `submitWithRetry` threw onto an error mapped from it. */
export function copyAttempts(from, to) {
  if (from?.idempotencyKey) to.idempotencyKey = from.idempotencyKey;
  if (Array.isArray(from?.attemptStatuses)) to.attemptStatuses = [...from.attemptStatuses];
  if (typeof from?.earlierAttemptMayHaveStored === 'boolean') to.earlierAttemptMayHaveStored = from.earlierAttemptMayHaveStored;
  return to;
}

/** Bind a logical submission to its auth scope, while permitting same-session token refresh. */
export function submissionOptions(api) {
  const auth = api.auth;
  if (!auth) return null; // Custom transports own their authentication.
  const snapshot = () => JSON.stringify([
    api.baseURL, auth.mode, auth.useCookieAuth, auth.sessionRevision,
    auth.getCurrentUser?.()?.id ?? auth.currentUser?.id ?? null, auth.getTenantId?.(),
    new Headers(auth.getAuthHeaders()).get('X-Workspace-Id'),
    auth.mode === 'apiKey' ? auth.getCurrentToken?.() ?? auth.currentToken : null,
  ]);
  const initial = snapshot();
  const sender = captureIdentity(auth); // also catches another person's token set before the page shows them
  return { __submitScopeGuard: () => {
    if (snapshot() !== initial || compareIdentity(auth, sender) !== 'same') throw new SubmitScopeChangedError();
  } };
}

/**
 * Map a 409 pre-admission rejection to `AdmissionConflictError` (scoped code from the contract's
 * `admission_error`). Any other error, including a 409 with no scoped code, is returned untouched.
 */
export function mapAdmissionError(error, { expectedRevision = null } = {}) {
  if (!(error instanceof APIError) || error.status !== 409) return error;
  const found = admissionErrorOf(error.detail);
  if (!found) return error;
  const mapped = new AdmissionConflictError(diag.scrubText(found.found.message || found.found.code), found.found.code, {
    status: 409,
    detail: error.detail,
    expectedRevision: found.body.expected_revision ?? expectedRevision,
    currentRevision: found.body.current_revision ?? null,
  });
  return copyAttempts(error, mapped);
}
