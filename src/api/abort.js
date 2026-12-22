/**
 * Cancellation helpers shared by the request path and the save retry (SDK-JS-NODE-CALLER-1).
 * An aborted call rejects with the signal's own reason (an `AbortError` unless the caller passed another),
 * never with an `APIError`.
 */
import * as diag from '../diagnostics.js';

/** The error an aborted `signal` stands for: its reason, else a fresh `AbortError`. */
export function abortError(signal) {
  return signal?.reason !== undefined ? signal.reason : new DOMException('Request aborted', 'AbortError');
}

/**
 * True when `error` is the reason of the caller's own aborted `signal`: it leaves untouched, by identity, before any
 * `instanceof` or property read (a `null`, a frozen Error or a Proxy reason included).
 */
export function isCallerReason(error, signal) {
  return Boolean(signal?.aborted) && Object.is(error, signal.reason);
}

/** Throw the abort error when `signal` is already aborted. */
export function throwIfAborted(signal) {
  if (signal?.aborted) throw abortError(signal);
}

/**
 * One chunk of a streamed body. After a cancellation it rejects with the caller's reason; any other failure of the
 * reader leaves as a fresh SDK error, as every transport failure does.
 */
export function readStreamChunk(reader, signal) {
  return diag.guard(() => reader.read(), signal);
}

/** `setTimeout` as a promise that stops at once when `signal` aborts (the timer is cleared, nothing keeps the process alive). */
export function sleepUnlessAborted(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError(signal));
    const onAbort = () => { clearTimeout(timer); reject(abortError(signal)); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
