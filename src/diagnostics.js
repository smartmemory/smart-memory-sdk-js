/**
 * The one door for SDK diagnostics (SDK-JS-NODE-CALLER-1 fix r2).
 *
 * Every console line, every error built from a caught value, and every error body the SDK keeps goes through
 * this module. Two layers:
 *   1. Allow-only for foreign errors: a value the SDK caught from a transport, a response reader or a callback is
 *      described by its class name and a short code only (`describe`). Its message, stack, properties and cause
 *      are never copied, logged or attached.
 *   2. Deny layer for service text kept on purpose (an HTTP error body, a receipt field): every string, at any
 *      depth, loses each credential the SDK has seen (`remember`), any `Bearer <value>`, and any header- or
 *      field-shaped credential (`authorization: ...`, `"refresh_token": "..."`).
 *
 * A caller's own abort reason is the one foreign value that passes through untouched (identity kept, never
 * mutated). `tests/unit/diagnosticsCensus.test.js` fails on any console call or catch site in `src/` that skips
 * this door and is not on its named allowlist.
 */

// ============================================================================
// 1. Constants
// ============================================================================

export const REDACTED = '[redacted]';
const MIN_SECRET_LENGTH = 6;
const MAX_SECRETS = 64;
const BEARER = /(Bearer\s+)[^\s"'`,;)}\]]+/gi;
const BASIC = /(Basic\s+)[A-Za-z0-9+/=]{6,}/g;
// `authorization: x`, `"x-api-key":"x"`, `refresh_token=x` ... in JSON, header dumps and query strings.
const FIELD = /((?:authorization|proxy-authorization|x-api-key|api[-_]?key|access[-_]?token|refresh[-_]?token|id[-_]?token|client[-_]?secret|password|cookie|set-cookie|token|secret)["']?\s*[:=]\s*["']?)(?!\[redacted\])[^"'\s,;&}\]]+/gi;
const NAME = /^[A-Za-z][A-Za-z0-9_$]{0,63}$/;
const CODE = /^(?:[A-Z][A-Z0-9_]{0,39}|[a-z][a-z0-9_]{0,39})$/;
const MAX_PROTO_DEPTH = 32;
// The SDK's own copy of the native `DOMException.prototype.name` getter, taken before any caller code runs.
const DOM_NAME = (() => {
  try { return Reflect.getOwnPropertyDescriptor(globalThis.DOMException?.prototype ?? {}, 'name')?.get; } catch { return undefined; }
})();

// ============================================================================
// 2. Secrets the SDK has seen
// ============================================================================

const secrets = new Set();
const transportFailures = new WeakSet();

/** Record a credential (bearer, API key, refresh, progress or Clerk token) so the deny layer removes it. */
export function remember(value) {
  if (typeof value !== 'string') return value;
  const bare = value.replace(/^(Bearer|Basic)\s+/i, '').trim();
  if (bare.length < MIN_SECRET_LENGTH || secrets.has(bare)) return value;
  secrets.add(bare);
  if (secrets.size > MAX_SECRETS) secrets.delete(secrets.values().next().value);
  return value;
}

// ============================================================================
// 3. Deny layer (service text kept on purpose)
// ============================================================================

/** `text` with every remembered credential, `Bearer`/`Basic` value and credential-shaped field removed. */
export function scrubText(text) {
  if (typeof text !== 'string' || !text) return text;
  let out = text.replace(BEARER, `$1${REDACTED}`).replace(BASIC, `$1${REDACTED}`).replace(FIELD, `$1${REDACTED}`);
  for (const secret of secrets) if (out.includes(secret)) out = out.split(secret).join(REDACTED);
  return out;
}

/** Plain-data copy of `value` with every string scrubbed and every key scrubbed, at any depth (cycles cut). */
export function scrubValue(value) {
  try {
    return copy(value, new WeakMap());
  } catch {
    // Fail closed (a pathological depth overflows the stack): nothing of the original is kept.
    return REDACTED;
  }
}

function copy(value, seen) {
  if (typeof value === 'string') return scrubText(value);
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    for (const item of value) out.push(copy(item, seen));
    return out;
  }
  const out = {};
  seen.set(value, out);
  for (const [key, item] of Object.entries(value)) out[scrubText(key)] = copy(item, seen);
  return out;
}

// ============================================================================
// 4. Allow-only layer (foreign errors)
// ============================================================================

/**
 * `TypeError`, `APIError 400 validation_error`, `TypeError (ECONNREFUSED)`: class name, status and code only.
 * Every field is read once through `readField` (no getter, `toString` or `Symbol.toPrimitive` of the foreign
 * value ever runs) and kept only as a primitive that passed its pattern; the joined text is scrubbed again.
 */
export function describe(value) {
  if (value === null || value === undefined) return 'unknown error';
  if (typeof value !== 'object' && typeof value !== 'function') return typeof value;
  const name = pickName(readName(value)) ?? pickName(readField(readField(value, 'constructor'), 'name')) ?? 'Error';
  const rawStatus = readField(value, 'status');
  const status = Number.isInteger(rawStatus) && rawStatus > 0 && rawStatus < 1000 ? rawStatus : undefined;
  const code = pickCode(readField(value, 'code')) ?? pickCode(readField(readField(value, 'cause'), 'code'));
  const parts = [name];
  if (status !== undefined) parts.push(String(status));
  if (code) parts.push(status !== undefined ? code : `(${code})`);
  return scrubText(parts.join(' '));
}

/**
 * The data value of `key` on `value` or its prototype chain, read without running foreign code: a property
 * descriptor is inspected (an accessor is never called) and anything that throws, including a Proxy trap,
 * reads as `undefined`. A primitive result cannot change between the check and its use.
 */
export function readField(value, key) {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return undefined;
  try {
    let target = value;
    for (let depth = 0; target && depth < MAX_PROTO_DEPTH; depth += 1) {
      const desc = Reflect.getOwnPropertyDescriptor(target, key);
      if (desc) return 'value' in desc ? desc.value : undefined;
      target = Reflect.getPrototypeOf(target);
    }
  } catch { /* a throwing Proxy trap reads as absent */ }
  return undefined;
}

/**
 * The class name of `value`. A platform `DOMException` keeps its name behind a native accessor, read here by the
 * SDK's own copy of that accessor (a brand check: it throws for anything that is not a real DOMException, so no
 * foreign getter runs); everything else gives its `name` data property.
 */
function readName(value) {
  if (DOM_NAME) {
    try { return DOM_NAME.call(value); } catch { /* not a platform DOMException */ }
  }
  return readField(value, 'name');
}

function pickName(name) {
  return typeof name === 'string' && NAME.test(name) ? name : undefined;
}

function pickCode(code) {
  if (typeof code !== 'string' || !CODE.test(code)) return undefined;
  return scrubText(code) === code ? code : undefined;
}

// ============================================================================
// 5. Foreign throws at the transport boundary
// ============================================================================

/**
 * The error to throw for a value a transport (`fetchFn`, global fetch, a response reader) threw.
 * An aborted caller signal yields the caller's own reason, untouched; anything else becomes a fresh SDK error
 * carrying only `describe(value)`: an `AbortError` stays an `AbortError`, the rest is a `TypeError` as fetch throws.
 */
export function transportFailure(value, signal) {
  if (signal?.aborted) return signal.reason !== undefined ? signal.reason : new DOMException('Request aborted', 'AbortError');
  const name = readName(value);
  if (name === 'AbortError') return new DOMException('Request aborted by the transport', 'AbortError');
  if (name === 'TimeoutError') return new DOMException('Request timed out in the transport', 'TimeoutError');
  const error = new TypeError(`Network request failed: ${describe(value)}`);
  const code = pickCode(readField(value, 'code')) ?? pickCode(readField(readField(value, 'cause'), 'code'));
  if (code) error.code = code;
  transportFailures.add(error);
  return error;
}

/** The SDK-authored summary of a failure: a `transportFailure` keeps its own message, anything else is described. */
export function summary(value) {
  return value && typeof value === 'object' && transportFailures.has(value) ? scrubText(value.message) : describe(value);
}

/** Run `call` (a transport or body read); a throw, sync or async, leaves as `transportFailure(thrown, signal)`. */
export async function guard(call, signal) {
  try {
    return await call();
  } catch (thrown) {
    throw transportFailure(thrown, signal);
  }
}

// ============================================================================
// 6. Console
// ============================================================================

/** `console.warn(message[: describe(cause)])`, the message scrubbed. The only console.warn in `src/`. */
export function warn(message, ...cause) {
  console.warn(line(message, cause));
}

/** `console.error(message[: describe(cause)])`, the message scrubbed. The only console.error in `src/`. */
export function error(message, ...cause) {
  console.error(line(message, cause));
}

function line(message, cause) {
  const text = typeof message === 'string' ? scrubText(message) : describe(message); // a foreign value is never coerced
  return cause.length ? `${text}: ${describe(cause[0])}` : text;
}
