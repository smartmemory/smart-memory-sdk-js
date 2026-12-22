import { assertAccount } from '../auth/requestIdentity.js';
import { fetchWithRecovery } from '../fetch/recovery.js';
import { isCallerReason, throwIfAborted } from './abort.js';
import * as diag from '../diagnostics.js';
import { APIError, ConflictCheckUndecidedError, DecisionConflictError, DecisionHistoryProtectedError, ReviewSettingUnavailableError } from '../errors/APIError.js';

function isRawBody(body) {
  return (typeof FormData !== 'undefined' && body instanceof FormData) ||
    (typeof Blob !== 'undefined' && body instanceof Blob);
}

/**
 * True when a thrown value is `fetch` reporting that the caller aborted the request.
 *
 * An abort is not a failure — it is the caller getting what it asked for — so it must
 * stay distinguishable from a genuine network fault. Wrapping it in
 * `APIError(..., 'network_error')` (which is what every other throw here becomes) would
 * force callers to report their own cancellations to the user as errors. Abort errors are
 * therefore rethrown untouched, so consumers can use the standard `err.name === 'AbortError'`
 * idiom rather than a SmartMemory-specific one.
 *
 * `DOMException` is not referenced by name: Node's undici throws a plain `DOMException`
 * polyfill and jsdom throws its own, so the `name` check is the portable test.
 */
function isAbortError(error) {
  return error?.name === 'AbortError';
}

/** `Network request failed: <class> (<code>)`: the transport's own text never reaches the message. */
function networkMessage(error) {
  const text = diag.summary(error);
  return text.startsWith('Network request failed: ') ? text : `Network request failed: ${text}`;
}

/** Read a 2xx body; a reader throw (a JSON parse error quotes the body) becomes an SDK error with no body text. */
async function readBody(response, kind, signal) {
  try {
    return await response[kind]();
  } catch (thrown) {
    throwIfAborted(signal);
    throw new APIError(`Response body could not be read: ${diag.describe(thrown)}`, response.status, 'invalid_response');
  }
}

export class BaseAPI {
  /**
   * @param {import('../auth/AuthCore.js').AuthCore} authCore
   * @param {{ fetchFn?: typeof globalThis.fetch }} [options]
   */
  constructor(authCore, { fetchFn } = {}) {
    this.auth = authCore;
    this._customFetchFn = fetchFn || null;
  }

  /** Resolved per request so function-form auth base URLs stay live. */
  get baseURL() {
    return this.auth.apiBaseUrl;
  }

  get fetchFn() {
    // Native fetch requires `this` to be Window/WorkerGlobalScope. Returning
    // a bare reference and calling it as `this.fetchFn(...)` loses that
    // binding and throws "Illegal invocation". Bind to globalThis so callers
    // can invoke the result as a free function. A custom fetch may be that same native function, so it is called
    // through a local variable (no receiver), never handed out bare.
    const custom = this._customFetchFn;
    return custom ? (url, init) => custom(url, init) : globalThis.fetch.bind(globalThis);
  }

  /**
   * Issue an authenticated request.
   *
   * `options` is forwarded to `fetch` (via `AuthCore.getRequestOptions`), so any standard
   * `RequestInit` key applies — notably `signal`, which cancels an in-flight request.
   * An aborted request rejects with the original `AbortError`, not an `APIError`.
   *
   * @param {string} endpoint - Path appended to the client's base URL.
   * @param {RequestInit & { signal?: AbortSignal }} [options]
   */
  async request(endpoint, options = {}) {
    // PERF-FIX-ASK-STREAM-1: `__rawResponse` hands back the open 2xx Response (body unread) for a streamed route;
    // auth, retry and error handling are the same as for a JSON reply.
    // DECISION-APPROVAL-RULES-1 fix r2 (M2): `__workspaceId` names the workspace of this one call (a settings page for a
    // workspace other than the one open); the client's current workspace is not changed. The service judges the header.
    const { __submitScopeGuard: checkScope, __rawResponse: rawResponse, __workspaceId: callWorkspace,
      ...requestOptions } = options;
    options = requestOptions;
    const forCall = h => (callWorkspace ? { ...h, 'X-Workspace-Id': callWorkspace } : h);
    // SDK-JS-NODE-CALLER-1: an already-aborted signal rejects before any request is built or sent.
    throwIfAborted(options.signal);
    assertAccount(this.auth);
    checkScope?.();
    const url = `${this.baseURL}${endpoint}`;
    const headers = {
      ...(isRawBody(options.body) ? {} : { 'Content-Type': 'application/json' }),
      ...forCall(this.auth.getAuthHeaders(options.headers))
    };

    const config = this.auth.getRequestOptions({ ...options, headers });

    try {
      const response = await fetchWithRecovery(this.auth, retry => {
        checkScope?.();
        return this.fetchFn(url, this.auth.getRequestOptions({ // diag-door: guarded-by-recovery
          ...config, headers: forCall(this.auth.getAuthHeaders(headers)),
          ...(retry ? { __isRetry: true } : {})
        }));
      }, { source: url, signal: options.signal, retry: !options.__isRetry });

      if (response.status === 401) {
        // Do not globally revoke cookie sessions from passive request failures.
        throw new APIError('Authentication required', 401, 'auth_expired');
      }

      if (!response.ok) {
        throw await this._handleError(response, options.signal);
      }

      if (rawResponse) {
        return response;
      }

      if (response.status === 204) {
        return null;
      }

      return await readBody(response, 'json', options.signal);
    } catch (error) {
      // The caller's own abort reason leaves first, by identity, before any of its properties is read (null too).
      if (isCallerReason(error, options.signal)) throw error; // diag-door: sdk-made-or-caller-reason
      checkScope?.();
      if (error?.recoverable === false) throw new APIError('Authentication required', 401, 'auth_expired');
      if (error instanceof APIError || error?.name === 'SessionRefreshError') throw error; // diag-door: sdk-made-or-caller-reason
      if (isAbortError(error)) throw error; // diag-door: sdk-made-or-caller-reason
      throw new APIError(networkMessage(error), 0, 'network_error');
    }
  }

  async get(endpoint, options = {}) {
    return this.request(endpoint, { ...options, method: 'GET' });
  }

  /**
   * Conditional GET (GRAPH-REFRESH-NOT-FULL-1): sends `If-None-Match: etag` when an ETag is given.
   *
   * Resolves `{ notModified: true, etag }` on a 304 (no body is read) or
   * `{ notModified: false, body, etag }` on a 2xx, where `etag` is the response's ETag header or null.
   * Errors, aborts and auth failures behave exactly as {@link BaseAPI#request}.
   *
   * @param {string} endpoint
   * @param {{ etag?: string|null, signal?: AbortSignal }} [options]
   * @returns {Promise<{notModified: boolean, body?: any, etag: string|null}>}
   */
  async getConditional(endpoint, { etag = null, ...options } = {}) {
    // SDK-JS-NODE-CALLER-1: an already-aborted signal rejects before any request is built or sent.
    throwIfAborted(options.signal);
    assertAccount(this.auth);
    const url = `${this.baseURL}${endpoint}`;
    const extra = etag ? { 'If-None-Match': etag } : {};
    const headers = {
      'Content-Type': 'application/json',
      ...this.auth.getAuthHeaders({ ...(options.headers || {}), ...extra })
    };
    const config = this.auth.getRequestOptions({ ...options, method: 'GET', headers });

    try {
      const response = await fetchWithRecovery(this.auth, retry => this.fetchFn( // diag-door: guarded-by-recovery
        url, this.auth.getRequestOptions({
          ...config, headers: this.auth.getAuthHeaders(headers),
          ...(retry ? { __isRetry: true } : {})
        })), { source: url, signal: options.signal, retry: !options.__isRetry });

      if (response.status === 401) {
        throw new APIError('Authentication required', 401, 'auth_expired');
      }
      const responseEtag = response.headers?.get?.('etag') || null;
      if (response.status === 304) {
        return { notModified: true, etag: responseEtag || etag };
      }
      if (!response.ok) {
        throw await this._handleError(response, options.signal);
      }
      const body = response.status === 204 ? null : await readBody(response, 'json', options.signal);
      return { notModified: false, body, etag: responseEtag };
    } catch (error) {
      // The caller's own abort reason leaves first, by identity, before any of its properties is read (null too).
      if (isCallerReason(error, options.signal)) throw error; // diag-door: sdk-made-or-caller-reason
      if (error?.recoverable === false) throw new APIError('Authentication required', 401, 'auth_expired');
      if (error instanceof APIError || error?.name === 'SessionRefreshError') throw error; // diag-door: sdk-made-or-caller-reason
      if (isAbortError(error)) throw error; // diag-door: sdk-made-or-caller-reason
      throw new APIError(networkMessage(error), 0, 'network_error');
    }
  }

  async post(endpoint, data, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: 'POST',
      body: isRawBody(data) ? data : JSON.stringify(data)
    });
  }

  async requestBinary(endpoint, options = {}) {
    assertAccount(this.auth);
    const url = `${this.baseURL}${endpoint}`;
    const headers = {
      ...(isRawBody(options.body) ? {} : { 'Content-Type': 'application/json' }),
      ...this.auth.getAuthHeaders(options.headers)
    };
    const config = this.auth.getRequestOptions({ ...options, headers });

    try {
      const response = await fetchWithRecovery(this.auth, retry => this.fetchFn( // diag-door: guarded-by-recovery
        url, this.auth.getRequestOptions({
          ...config, headers: this.auth.getAuthHeaders(headers),
          ...(retry ? { __isRetry: true } : {})
        })
      ), { source: url, signal: options.signal, retry: !options.__isRetry });

      if (response.status === 401) {
        throw new APIError('Authentication required', 401, 'auth_expired');
      }

      if (!response.ok) {
        throw await this._handleError(response, options.signal);
      }

      return await readBody(response, 'arrayBuffer', options.signal);
    } catch (error) {
      if (isCallerReason(error, options.signal)) throw error; // diag-door: sdk-made-or-caller-reason
      if (error?.recoverable === false) throw new APIError('Authentication required', 401, 'auth_expired');
      if (error instanceof APIError || error?.name === 'SessionRefreshError') throw error; // diag-door: sdk-made-or-caller-reason
      if (isAbortError(error)) throw error; // diag-door: sdk-made-or-caller-reason
      throw new APIError(networkMessage(error), 0, 'network_error');
    }
  }

  async postForm(endpoint, formData, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: 'POST',
      body: formData
    });
  }

  async put(endpoint, data, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: 'PUT',
      body: JSON.stringify(data)
    });
  }

  async patch(endpoint, data, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: 'PATCH',
      body: JSON.stringify(data)
    });
  }

  async delete(endpoint, options = {}) {
    return this.request(endpoint, { ...options, method: 'DELETE' });
  }

  /** @private */
  async _handleError(response, signal) {
    let errorData;
    const contentType = response.headers?.get?.('content-type');

    try {
      if (contentType?.includes('application/json')) {
        errorData = await response.json(); // diag-door: throw-discarded
      } else {
        errorData = { message: await response.text() }; // diag-door: throw-discarded
      }
    } catch {
      throwIfAborted(signal);
      errorData = { message: `HTTP ${response.status}` };
    }

    // An upstream body can echo the request headers: the deny layer scrubs `detail` and the message at any depth.
    errorData = diag.scrubValue(errorData);
    const message = diag.scrubText(this._extractMessage(errorData, response.status));
    let error;
    if (response.status === 409 && errorData?.detail?.error_code === DecisionHistoryProtectedError.code) {
      error = new DecisionHistoryProtectedError(message, errorData);
    } else if (response.status === 409 && errorData?.detail?.error === ConflictCheckUndecidedError.code) {
      error = new ConflictCheckUndecidedError(message, errorData);
    } else if (response.status === 409 && errorData?.detail?.error_code === DecisionConflictError.code) {
      error = new DecisionConflictError(message, errorData);
    } else if (response.status === 503 && (errorData?.error_code ?? errorData?.detail?.error_code) === ReviewSettingUnavailableError.code) {
      error = new ReviewSettingUnavailableError(message, errorData);
    } else {
      error = new APIError(message, response.status, errorData);
    }
    // Retry-After as seconds (the HTTP-date form is ignored: nothing in the save path honors it).
    const retryAfterHeader = response.headers?.get?.('retry-after');
    const retryAfter = retryAfterHeader == null || retryAfterHeader === '' ? NaN : Number(retryAfterHeader);
    if (Number.isFinite(retryAfter) && retryAfter >= 0) error.retryAfterMs = Math.round(retryAfter * 1000);
    return error;
  }

  /**
   * Coerce a FastAPI/JSON error body into a human-readable string.
   *
   * FastAPI's `detail` may be a plain string, a structured object
   * (e.g. `{code, current_version}`), or an array of 422 validation errors.
   * Passing a non-string straight to `new APIError(message)` makes the Error
   * base coerce it to the literal `"[object Object]"` — which the BETA-NDA-1
   * gate rendered to the user on a 409 version_mismatch. Always return a string;
   * the full body is still preserved on `error.detail` (3rd APIError arg) so
   * callers like ndaGate.js can read `error.detail.detail.code`.
   * @private
   */
  _extractMessage(errorData, status) {
    const detail = errorData?.detail;
    if (typeof detail === 'string') return detail;
    if (detail && typeof detail === 'object') {
      if (typeof detail.message === 'string') return detail.message; // diag-door: scrubbed-service-text
      if (typeof detail.code === 'string') return detail.code;
      if (Array.isArray(detail) && typeof detail[0]?.msg === 'string') return detail[0].msg;
    }
    if (typeof errorData?.message === 'string') return errorData.message; // diag-door: scrubbed-service-text
    return `HTTP ${status}`;
  }
}
