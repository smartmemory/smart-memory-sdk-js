/**
 * Whose request is this? (BUG-SDK-RESEND-OTHER-USER-1)
 *
 * `captureIdentity` notes at the first send who is signed in; `compareIdentity` says before a second send whether that
 * is still so. A renewed token is not another person, so a changed token is judged by where it came from: a renewal by
 * this SDK continues the same line, a token put in by the app must name the same user and tenant itself.
 * Everything here stays in memory; no value is logged or put in an error.
 */

/** auth -> `{ token, line }`: the token last seen and the object standing for its unbroken line of SDK renewals. */
const lines = new WeakMap();

const text = value => (value == null || value === '' ? null : String(value));

const tokenOf = auth => text(auth.currentToken)?.replace(/^Bearer /, '') ?? null;

/** The current token's line; a token that did not come through `replaceToken` starts a new one. */
function lineOf(auth) {
  const token = tokenOf(auth);
  let entry = lines.get(auth);
  if (!entry || entry.token !== token) {
    entry = { token, line: {} };
    lines.set(auth, entry);
  }
  return entry.line;
}

/** Set the token of the session that is already there (a renewal, or a dropped stale bearer): same person. */
export function replaceToken(auth, token) {
  const line = lineOf(auth);
  auth.currentToken = token;
  lines.set(auth, { token: tokenOf(auth), line });
}

/**
 * The user and tenant a service token names (`sub`, `tenant_id`), or null for a token that cannot be read. Only ever
 * used to stop a send, never to grant anything, so the signature is not checked here.
 */
function claimsOf(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { sub, tenant_id: tenant } = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), c => c.charCodeAt(0))));
    return text(sub) ? { user: text(sub), tenant: text(tenant) } : null;
  } catch {
    return null;
  }
}

/** Who is signed in now. Synchronous, so it can stand directly before a send. */
export function captureIdentity(auth) {
  return {
    revision: auth.sessionRevision ?? null,
    user: text(auth.currentUser?.id),
    userTenant: text(auth.currentUser?.tenant_id),
    tenant: text(auth.tokenManager?.getTenantId?.()),
    token: tokenOf(auth),
    line: lineOf(auth),
  };
}

/** One page field; a field first known now is judged by what the first token named. */
function compareField(before, now, named) {
  if (before === now) return 'same';
  if (before !== null) return 'changed';
  if (named == null) return 'unknown';
  return named === now ? 'same' : 'changed';
}

function compareToken(before, now) {
  if (before.token === now.token) return 'same';
  const old = claimsOf(before.token);
  const current = claimsOf(now.token);
  const user = old?.user ?? before.user;
  const tenant = old?.tenant ?? before.userTenant;
  if (current && user !== null && current.user !== user) return 'changed';
  if (current?.tenant && tenant !== null && current.tenant !== tenant) return 'changed';
  if (before.line === now.line) return 'same';
  return current?.tenant && user !== null && tenant !== null ? 'same' : 'unknown';
}

/**
 * Compare the person and tenant with those of `before`; a local sign-out in between counts as a change.
 * `unknown`: nothing proves that it is the same person (for example an unreadable token put in by the app).
 * @returns {'same' | 'changed' | 'unknown'}
 */
export function compareIdentity(auth, before) {
  const now = captureIdentity(auth);
  if (now.revision !== before.revision) return 'changed'; // a sign-out happened in between
  const named = before.user !== null && before.tenant !== null ? null : claimsOf(before.token);
  const results = [
    compareField(before.user, now.user, named?.user),
    compareField(before.tenant, now.tenant, named?.tenant),
    // A user object without a tenant says nothing about it; only two known values can differ.
    before.userTenant !== null && now.userTenant !== null ? compareField(before.userTenant, now.userTenant) : 'same',
    compareToken(before, now),
  ];
  return ['changed', 'unknown'].find(result => results.includes(result)) ?? 'same';
}
