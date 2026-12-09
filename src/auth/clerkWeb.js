import * as diag from '../diagnostics.js';
export const CLERK_APPEARANCE = {
  variables: {
    colorBackground: 'transparent',
    colorPrimary: '#2563eb',
    colorText: '#ffffff',
    colorTextSecondary: '#cbd5e1',
    colorInputBackground: '#0f172a',
    colorInputText: '#ffffff',
    borderRadius: '0.5rem',
  },
  elements: {
    rootBox: 'w-full px-2 overflow-visible',
    cardBox: 'w-full overflow-visible',
    card: 'w-full bg-transparent shadow-none border-0 p-0 overflow-visible',
    header: 'hidden',
    socialButtonsBlockButton: '!bg-white text-slate-900 hover:!bg-slate-100 border border-slate-300',
    socialButtonsBlockButtonText: 'text-slate-900 font-semibold',
    socialButtonsIconButton: '!bg-white text-slate-900 hover:!bg-slate-100 border border-slate-300',
    dividerLine: 'bg-slate-600',
    dividerText: 'text-slate-300',
    formFieldRow: 'px-1 overflow-visible',
    formFieldLabel: 'text-slate-100 pl-1',
    formFieldInput: '!bg-slate-100 border-slate-300 !text-slate-950 placeholder:text-slate-500',
    otpCodeFieldInput: '!bg-white border-slate-300 !text-slate-950',
    formFieldSuccessText: 'text-emerald-300',
    formFieldErrorText: 'text-red-300',
    formButtonPrimary: 'bg-blue-600 hover:bg-blue-500 text-white',
    footerActionLink: 'text-blue-400 hover:text-blue-300',
    // Clerk paints the footer with TWO stacked background-image layers, the
    // second an opaque black linear-gradient — !bg-transparent only overrides
    // background-COLOR, so !bg-none is required to kill the background-IMAGE
    // and let the card show through. Verified against live DOM 2026-05-28.
    footer: '!bg-transparent !bg-none',
    footerAction: '!bg-transparent',
    badge: 'hidden',
    // The "Last used" pill is cl-lastAuthenticationStrategyBadge, NOT cl-badge —
    // the badge:'hidden' above never caught it. It also clips past the card edge.
    lastAuthenticationStrategyBadge: 'hidden',
  },
};

/**
 * @param {(options?: { skipCache?: boolean }) => string | null | undefined | Promise<string | null | undefined>} getToken
 *   Clerk's `getToken`; a synchronous one is accepted too.
 * @param {number} [attempts]
 * @param {number} [delayMs]
 * @returns {Promise<string | null | undefined>}
 */
export async function getClerkTokenWithRetry(getToken, attempts = 8, delayMs = 300) {
  for (let i = 0; i < attempts; i += 1) {
    let token = null;
    try {
      token = await getToken({ skipCache: true });
    } catch {
      token = await getToken();
    }
    if (token) return token;
    if (i < attempts - 1) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return null;
}

/**
 * @param {{ apiBaseUrl: string, getToken: (options?: { skipCache?: boolean }) => string | null | undefined | Promise<string | null | undefined> }} options
 * @returns {Promise<{ response: Response, accessToken: string | null, workspaceId: string | null, teamId: string | null }>}
 */
export async function exchangeClerkSession({
  apiBaseUrl,
  getToken,
}) {
  const clerkToken = await getClerkTokenWithRetry(getToken);
  if (!clerkToken) {
    throw new Error('Missing Clerk token after retries');
  }
  diag.remember(clerkToken);
  const resp = await diag.guard(() => fetch(`${apiBaseUrl}/auth/clerk/session`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${clerkToken}` },
    credentials: 'include',
  }));
  if (!resp.ok) {
    // Service text kept for the caller: the deny layer removes the Clerk token and any credential it echoes.
    const detail = await resp.text().catch(() => ''); // diag-door: throw-discarded
    throw new Error(diag.scrubText(detail) || `Session bootstrap failed (${resp.status})`);
  }
  const workspaceId = resp.headers.get('x-sm-workspace-id');
  return {
    response: resp,
    accessToken: diag.remember(resp.headers.get('x-sm-access-token')),
    workspaceId,
    teamId: workspaceId,
  };
}
