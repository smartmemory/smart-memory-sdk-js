/**
 * Whose request is this? (BUG-SDK-RESEND-OTHER-USER-1)
 *
 * `captureIdentity` notes at the first send who is signed in; `compareIdentity` says before a second send whether that
 * is still so. A renewed token is not another person, so a changed token is judged by where it came from: a renewal by
 * this SDK continues the same line, a token put in by the app must name the same user and tenant itself.
 * Everything here stays in memory; no value is logged or put in an error.
 */
import * as diag from '../diagnostics.js';

/** auth -> `{ token, line }`: the token last seen and the object standing for its unbroken line of SDK renewals. */
const lines = new WeakMap();

/** auth -> `{ token, user }` this page had when it learned that the session is another person's (see `holdAccount`). */
const holds = new WeakMap();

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
  const hold = isHeld(auth);
  auth.currentToken = token;
  if (hold) hold.token = tokenOf(auth); // a renewal is not a sign-in: it does not end a hold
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
  // The stored tenant can only stop a send of a known person, it proves nothing.
  const shownTenant = tenant ?? (user === null ? null : before.tenant);
  if (current && user !== null && current.user !== user) return 'changed';
  if (current?.tenant && shownTenant !== null && current.tenant !== shownTenant) return 'changed';
  if (before.line === now.line) return 'same';
  return current?.tenant && user !== null && tenant !== null ? 'same' : 'unknown';
}

/**
 * Compare the person and tenant with those of `before`; a local sign-out in between counts as a change.
 * `unknown`: nothing proves that it is the same person (for example an unreadable token put in by the app).
 * @returns {'same' | 'changed' | 'unknown'}
 */
export function compareIdentity(auth, before) {
  if (isHeld(auth)) return 'changed';
  return compareStates(before, captureIdentity(auth));
}

function compareStates(before, now) {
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

/**
 * Does a token the server just issued belong to the person of this page? (BUG-SDK-REFRESH-INSTALLS-OTHER-USER-1)
 * `sender` is who asked for it. A token that names nobody belongs to whoever asked.
 * @returns {'same' | 'changed' | 'unknown' | 'moved'} `moved`: the page itself shows someone else since it asked
 */
export function compareRenewal(auth, token, sender = captureIdentity(auth)) {
  const now = captureIdentity(auth);
  const renewed = { ...now, token: text(token)?.replace(/^Bearer /, '') ?? null };
  const before = claimsOf(renewed.token) ? now : { ...sender, tenant: now.tenant };
  const verdict = compareStates(before, renewed);
  if (verdict !== 'changed') return verdict;
  return now.user === sender.user && now.userTenant === sender.userTenant ? 'changed' : 'moved';
}

/** Does a readable token name another person or tenant than this page? Null for a token that names nobody. */
export function namesOther(auth, token) {
  return claimsOf(text(token)) ? compareRenewal(auth, token) === 'changed' : null;
}

/**
 * Is an account (`user`, `tenant`) the person of this page? `own` needs the same user and the same tenant. The tenant
 * left in the shared storage is not asked: another tab may have put it there.
 * @returns {'own' | 'other' | 'unknown'}
 */
export function whoseAccount(auth, account) {
  const named = claimsOf(tokenOf(auth));
  const user = text(auth.currentUser?.id) ?? named?.user ?? null;
  const tenant = text(auth.currentUser?.tenant_id) ?? (named?.user === user ? named?.tenant : null) ?? null;
  const other = { user: text(account?.user), tenant: text(account?.tenant) };
  if (user === null || other.user === null) return 'unknown';
  if (other.user !== user) return 'other';
  if (tenant === null || other.tenant === null) return 'unknown';
  return other.tenant === tenant ? 'own' : 'other';
}

/** Does a readable token name the person of this page? False for one that names nobody. */
export function namesOwn(auth, token) {
  return whoseAccount(auth, claimsOf(text(token)?.replace(/^Bearer /, ''))) === 'own';
}

const userKey = auth => {
  const user = auth.currentUser;
  return text(user?.id) === null ? null : JSON.stringify([text(user.id), text(user.tenant_id)]);
};

/**
 * Stop every new request of this page: the browser's session belongs to someone else, so a cookie would send this
 * page's content under that name. The hold ends by itself when a new token or user is put in (a sign-in), or with
 * `releaseAccount`. Dropping the token or user does not end it.
 */
export function holdAccount(auth) {
  const hold = { token: tokenOf(auth), user: userKey(auth) };
  holds.set(auth, hold);
  return hold;
}

export function releaseAccount(auth) {
  holds.delete(auth);
}

/** The hold in force, or null. */
export function isHeld(auth) {
  const hold = holds.get(auth);
  if (!hold) return null;
  const token = tokenOf(auth);
  const user = userKey(auth);
  if ((token === null || token === hold.token) && (user === null || user === hold.user)) return hold;
  holds.delete(auth);
  return null;
}

/** A stopped request or renewal: an `AbortError` a page can tell apart by its fixed `detail`. */
export function accountChangedError() {
  const error = new DOMException('Signed out or signed in as someone else, nothing was sent', 'AbortError');
  return Object.assign(error, { detail: 'account_changed' });
}

/** Directly before a first send, with nothing awaited in between. */
export function assertAccount(auth) {
  if (!isHeld(auth)) return;
  diag.warn('[session] The session belongs to someone else; nothing is sent until someone is signed in here');
  throw accountChangedError();
}
