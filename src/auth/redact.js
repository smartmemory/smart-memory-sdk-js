/**
 * Keep the bearer credential out of every diagnostic the SDK writes or throws (SDK-JS-NODE-CALLER-1).
 * A supported `fetchFn` or an upstream error body may echo request headers; the SDK removes the credential
 * from the message it logs and from the error it throws, at both boundaries.
 */
const REDACTED = '[redacted]';
const MIN_SECRET_LENGTH = 6;
const BEARER = /(Bearer\s+)[^\s"'`,;)}\]]+/gi;
const MAX_DEPTH = 8;

/** `text` with each secret and any `Bearer <value>` removed. */
export function redactText(text, secrets = []) {
  if (typeof text !== 'string' || !text) return text;
  let out = text.replace(BEARER, `$1${REDACTED}`);
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length >= MIN_SECRET_LENGTH) out = out.split(secret).join(REDACTED);
  }
  return out;
}

/** Copy of `value` with every string redacted (objects and arrays walked to a bounded depth). */
export function redactDeep(value, secrets = [], depth = 0) {
  if (typeof value === 'string') return redactText(value, secrets);
  if (!value || typeof value !== 'object' || depth >= MAX_DEPTH) return value;
  if (Array.isArray(value)) return value.map(item => redactDeep(item, secrets, depth + 1));
  const out = {};
  for (const [key, item] of Object.entries(value)) out[key] = redactDeep(item, secrets, depth + 1);
  return out;
}

/** The credentials an `AuthCore` currently holds (the raw token and its `Bearer` header form). */
export function secretsOf(auth) {
  const token = auth?.getCurrentToken?.() ?? auth?.currentToken;
  return typeof token === 'string' && token ? [token.replace(/^Bearer\s+/i, '')] : [];
}
