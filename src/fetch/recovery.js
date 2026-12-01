import { abortError, isCallerReason } from '../api/abort.js';
import * as diag from '../diagnostics.js';

/** Wait for shared recovery work, but let an aborted caller stop waiting without cancelling it. */
function untilAborted(work, signal) {
  const promise = Promise.resolve(work);
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(abortError(signal));
    if (signal.aborted) onAbort();
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      value => { signal.removeEventListener('abort', onAbort); resolve(value); },
      // `work` is AuthCore's refresh or session check: it rejects only with SDK-made errors.
      error => { signal.removeEventListener('abort', onAbort); reject(error); } // diag-door: sdk-made-only
    );
  });
}

/** Shared retry policy. Only a definitive HTTP 401 is replayed, never a network error. */
export async function fetchWithRecovery(auth, send, { source, signal, retry = true } = {}) {
  const workspace = () => new Headers(auth.getAuthHeaders()).get('X-Workspace-Id');
  const initialWorkspace = workspace();
  const initialToken = new Headers(auth.getAuthHeaders()).get('Authorization');
  const checkScope = () => {
    if (workspace() !== initialWorkspace) throw new DOMException('Workspace changed during request', 'AbortError');
  };
  // The one transport boundary: a transport throw leaves as the caller's abort reason or a fresh SDK error.
  const call = retry => diag.guard(() => send(retry), signal);
  try {
    let response = await call(false);
    if (response.status === 401 && retry) {
      diag.warn('[session] Unauthorized; refreshing and retrying once');
      auth.connection?.report(source, 'Refreshing session');
      checkScope();
      if (signal?.aborted) throw abortError(signal);
      // Another concurrent request may already have renewed this credential.
      if (new Headers(auth.getAuthHeaders()).get('Authorization') === initialToken) await untilAborted(auth.refreshToken(), signal);
      checkScope();
      if (signal?.aborted) throw abortError(signal);
      response = await call(true);
    }
    if (response.status === 401) {
      diag.warn('[session] Authentication required after recovery');
      await untilAborted(auth.clearIfSessionLost ? auth.clearIfSessionLost() : auth.clearLocalAuth?.(), signal);
    } else if (response.status === 429 || response.status >= 500) {
      diag.warn(`[session] Service unavailable: HTTP ${response.status}`);
      auth.connection?.report(source, `HTTP ${response.status}`);
    } else {
      auth.connection?.report(source, null);
    }
    return response;
  } catch (error) {
    // Only SDK-made errors and the caller's own abort reason reach here (transport throws are replaced in `call`).
    // The caller's reason leaves untouched, by identity, before any property of it is read (null or a getter too).
    if (isCallerReason(error, signal)) {
      auth.connection?.report(source, null);
      throw error; // diag-door: sdk-made-or-caller-reason
    }
    if (error?.name === 'AbortError') auth.connection?.report(source, null);
    if (error?.name !== 'AbortError' && error?.recoverable !== false) {
      const summary = diag.describe(error);
      diag.warn('[session] Connection interrupted', error);
      auth.connection?.report(source, summary);
    }
    throw error; // diag-door: sdk-made-or-caller-reason
  }
}

export function resolveURL(input) {
  return new URL(input instanceof Request ? input.url : String(input),
    typeof location !== 'undefined' ? location.href : 'http://localhost');
}

export function isTrusted(auth, url, apiBases = []) {
  return [auth.apiBaseUrl || '/', ...apiBases].some(value => {
    const base = resolveURL(value);
    const path = base.pathname.replace(/\/$/, '');
    return url.origin === base.origin && (!path || url.pathname === path || url.pathname.startsWith(`${path}/`));
  });
}
