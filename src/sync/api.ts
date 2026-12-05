import { Platform } from 'react-native';
import Constants from 'expo-constants';
import type { SyncRequest, SyncResponse } from './protocol';

export class ApiError extends Error {
  constructor(
    message: string,
    /** HTTP status, or 0 when the server could not be reached. */
    public status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiUser {
  id: string;
  email: string;
  name?: string;
}

export function apiBaseUrl(): string {
  const env = process.env.EXPO_PUBLIC_API_URL;
  if (env) return env.replace(/\/$/, '');
  if (Platform.OS === 'web') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
    return `http://${host}:3000`;
  }
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) return `http://${hostUri.split(':')[0]}:3000`;
  return 'http://10.0.2.2:3000';
}

async function call(path: string, init: { method?: string; token?: string; body?: unknown }): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl()}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection.', 0);
  }
  if (!res.ok) {
    let message = `Request failed (${res.status}).`;
    try {
      const body = (await res.json()) as { message?: string; error?: string };
      message = body.message ?? body.error ?? message;
    } catch {
      // keep the generic message
    }
    throw new ApiError(message, res.status);
  }
  return res;
}

async function authenticate(path: string, body: Record<string, unknown>): Promise<{ token: string; user: ApiUser }> {
  const res = await call(path, { method: 'POST', body });
  const token = res.headers.get('set-auth-token');
  if (!token) throw new ApiError('The server did not return a session.', res.status);
  const json = (await res.json()) as { user: ApiUser };
  return { token, user: json.user };
}

export const signUp = (email: string, password: string) =>
  authenticate('/api/auth/sign-up/email', { email, password, name: email.split('@')[0] || 'Lifter' });

export const signIn = (email: string, password: string) =>
  authenticate('/api/auth/sign-in/email', { email, password });

export const signInWithGoogleIdToken = (idToken: string) =>
  authenticate('/api/auth/sign-in/social', { provider: 'google', idToken: { token: idToken } });

/** The Google consent URL for the browser flow. The server ends on /mobile-auth, which redirects to `target`. */
export async function googleAuthUrl(target: string): Promise<string> {
  const res = await call('/api/auth/sign-in/social', {
    method: 'POST',
    body: {
      provider: 'google',
      callbackURL: `/mobile-auth?target=${encodeURIComponent(target)}`,
      disableRedirect: true,
    },
  });
  const json = (await res.json()) as { url?: string };
  if (!json.url) throw new ApiError('Google sign-in is not available.', 404);
  return json.url;
}

/** Wraps a token we already hold (from the browser hand-off) with its user. */
export async function userForToken(token: string): Promise<{ token: string; user: ApiUser }> {
  return { token, user: await getMe(token) };
}

export async function getMe(token: string): Promise<ApiUser> {
  return (await (await call('/api/v1/me', { token })).json()) as ApiUser;
}

export async function postSync(token: string, req: SyncRequest): Promise<SyncResponse> {
  return (await (await call('/api/v1/sync', { method: 'POST', token, body: req })).json()) as SyncResponse;
}

export async function deleteAccount(token: string): Promise<void> {
  await call('/api/v1/account', { method: 'DELETE', token });
}

/** Best effort: the token is forgotten locally whatever the server says. */
export async function signOut(token: string): Promise<void> {
  try {
    await call('/api/auth/sign-out', { method: 'POST', token, body: {} });
  } catch {
    // ignore
  }
}
