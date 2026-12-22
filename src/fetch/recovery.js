import { abortError, isCallerReason } from '../api/abort.js';
import { captureIdentity, compareIdentity } from '../auth/requestIdentity.js';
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

/**
 * The person or tenant a request was made for is no longer the one signed in. Still an `AbortError`, as for a changed workspace, but with a
 * fixed `detail` and a message a page can show, because pages often hide a plain `AbortError`.
 */
function accountChangedError() {
  const error = new DOMException('Signed out or signed in as someone else, nothing was sent again', 'AbortError');
  return Object.assign(error, { detail: 'account_changed' });
}

/**
 * Shared retry policy. Only a definitive HTTP 401 is replayed, never a network error, and only for the person, tenant
 * and workspace it was first sent for (BUG-SDK-RESEND-OTHER-USER-1). Otherwise it ends as an `AbortError` with
 * `detail: 'account_changed'`.
 */
export async function fetchWithRecovery(auth, send, { source, signal, retry = true } = {}) {
  const workspace = () => new Headers(auth.getAuthHeaders()).get('X-Workspace-Id');
  const initialWorkspace = workspace();
  const initialToken = new Headers(auth.getAuthHeaders()).get('Authorization');
  const sender = captureIdentity(auth);
  const checkSender = () => {
    if (compareIdentity(auth, sender) === 'same') return;
    diag.warn('[session] Signed-in account changed during a request; it is not sent again');
    throw accountChangedError();
  };
  const checkScope = () => {
    checkSender();
    if (workspace() !== initialWorkspace) throw new DOMException('Workspace changed during request', 'AbortError');
  };
  // The connection notices belong to whoever is signed in: only an answer to provably the same person says anything
  // there. `unknown` is not proof, so it neither sets nor clears one.
  const report = reason => {
    if (compareIdentity(auth, sender) === 'same') auth.connection?.report(source, reason);
  };
  // Under its own key, so it can always be withdrawn without touching a notice of another request.
  const refreshing = Symbol('refreshing');
  let refreshReported = false;
  let renewing = false;
  // The one transport boundary: a transport throw leaves as the caller's abort reason or a fresh SDK error.
  const call = retry => diag.guard(() => send(retry), signal);
  try {
    let response = await call(false);
    if (response.status === 401 && retry) {
      diag.warn('[session] Unauthorized; refreshing and retrying once');
      checkScope();
      if (signal?.aborted) throw abortError(signal);
      refreshReported = true;
      auth.connection?.report(refreshing, 'Refreshing session');
      // Another concurrent request may already have renewed this credential.
      if (new Headers(auth.getAuthHeaders()).get('Authorization') === initialToken) {
        renewing = true;
        await untilAborted(auth.refreshToken(), signal);
        renewing = false;
      }
      if (signal?.aborted) throw abortError(signal);
      checkScope(); // directly before the second send: nothing may be awaited between these two lines
      response = await call(true);
    }
    if (response.status === 401) {
      checkSender(); // the session to clear must be the one that was refused
      diag.warn('[session] Authentication required after recovery');
      await untilAborted(auth.clearIfSessionLost ? auth.clearIfSessionLost() : auth.clearLocalAuth?.(), signal);
    } else if (response.status === 429 || response.status >= 500) {
      diag.warn(`[session] Service unavailable: HTTP ${response.status}`);
      report(`HTTP ${response.status}`);
    } else {
      report(null);
    }
    return response;
  } catch (error) {
    // Only SDK-made errors and the caller's own abort reason reach here (transport throws are replaced in `call`).
    // The caller's reason leaves untouched, by identity, before any property of it is read (null or a getter too).
    if (isCallerReason(error, signal)) {
      report(null);
      throw error; // diag-door: sdk-made-or-caller-reason
    }
    if (error?.name === 'AbortError') {
      report(null);
      // A refresh overtaken by another sign-in stops with a bare AbortError: say what happened instead.
      if (renewing) checkScope();
    }
    if (error?.name !== 'AbortError' && error?.recoverable !== false) {
      const summary = diag.describe(error);
      diag.warn('[session] Connection interrupted', error);
      report(summary);
    }
    throw error; // diag-door: sdk-made-or-caller-reason
  } finally {
    if (refreshReported) auth.connection?.report(refreshing, null);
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
