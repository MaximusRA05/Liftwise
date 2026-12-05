import type { AccountStatus } from './useAccount';

/** The first-launch offer shows once, and only to someone who is signed out. */
export function shouldOfferSignIn(status: AccountStatus, offered: boolean): boolean {
  return status === 'signedOut' && !offered;
}

export const GENERIC_ERROR = "Couldn't finish Google sign-in.";
export const PASSWORD_ACCOUNT_ERROR = 'This email already has a password account. Sign in with email.';
export const NOT_SET_UP_ERROR = "Google sign-in isn't set up yet.";

/** Reads what the server's /mobile-auth page put on the app URL: a token and the nonce, or an error. */
export function parseAuthCallback(url: string): { token: string; n: string } | { error: string; n?: string } {
  try {
    const u = new URL(url);
    const n = u.searchParams.get('n') ?? undefined;
    const token = u.searchParams.get('token');
    if (token) return { token, n: n ?? '' };
    return { error: u.searchParams.get('error') || '1', ...(n ? { n } : {}) };
  } catch {
    return { error: '1' };
  }
}

/** The pending nonce must exist and equal the one the callback carries. */
export function nonceMatches(pending: string | null, n: string | undefined): boolean {
  return !!pending && !!n && pending === n;
}

/** Maps an `error` from the /mobile-auth redirect to what the screen should do. */
export function callbackOutcome(error: string): GoogleOutcome {
  if (error === 'access_denied') return 'cancelled';
  if (error === 'account_not_linked') return { error: PASSWORD_ACCOUNT_ERROR };
  if (error === 'not_configured') return 'notConfigured';
  return { error: GENERIC_ERROR };
}

/** A server message (or better-auth code) for the Android ID-token path. */
export function serverErrorMessage(message: string, code: string | undefined): string {
  if (code === 'ACCOUNT_NOT_LINKED' || /account not linked/i.test(message)) return PASSWORD_ACCOUNT_ERROR;
  return message;
}

export type GoogleOutcome = 'signedIn' | 'cancelled' | 'notConfigured' | { error: string };

/** Maps google-signin error codes (and browser-session results) to what the screen should do. */
export function googleOutcome(code: unknown): GoogleOutcome {
  if (code === 'SIGN_IN_CANCELLED' || code === 'IN_PROGRESS' ||
    code === 'ASYNC_OP_IN_PROGRESS' || code === '12501' || code === 12501 || code === 'cancel' || code === 'dismiss') {
    return 'cancelled';
  }
  if (code === 10 || code === '10' || code === 'DEVELOPER_ERROR') {
    return { error: "Google sign-in isn't set up for this build (SHA-1 not registered)." };
  }
  if (code === 'PLAY_SERVICES_NOT_AVAILABLE') {
    return { error: 'Google Play Services is not available on this device.' };
  }
  return { error: 'Google sign-in failed.' };
}
