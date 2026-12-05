import type { AccountStatus } from './useAccount';

/** The first-launch offer shows once, and only to someone who is signed out. */
export function shouldOfferSignIn(status: AccountStatus, offered: boolean): boolean {
  return status === 'signedOut' && !offered;
}

/** Reads the token the server's /mobile-auth page put on the app URL. */
export function parseAuthCallback(url: string): { token: string } | { error: true } {
  try {
    const u = new URL(url);
    const token = u.searchParams.get('token');
    if (token) return { token };
  } catch {
    // fall through
  }
  return { error: true };
}

export type GoogleOutcome = 'signedIn' | 'cancelled' | 'notConfigured' | { error: string };

/** Maps google-signin error codes (and browser-session results) to what the screen should do. */
export function googleOutcome(code: unknown): GoogleOutcome {
  if (code === 'SIGN_IN_CANCELLED' || code === 'IN_PROGRESS' || code === 'cancel' || code === 'dismiss') {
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
