import { Platform } from 'react-native';
import Constants from 'expo-constants';
import type { SyncRequest, SyncResponse } from './protocol';

export class ApiError extends Error {
  constructor(
    message: string,
    /** HTTP status, or 0 when the server could not be reached. */
    public status: number,
    /** The better-auth error code, when the server sent one. */
    public code?: string,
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
    let code: string | undefined;
    try {
      const body = (await res.json()) as { message?: string; error?: string; code?: string };
      message = body.message ?? body.error ?? message;
      code = body.code;
    } catch {
      // keep the generic message
    }
    throw new ApiError(message, res.status, code);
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

/** The server page that starts the browser flow (it sets the state cookie in the browser itself). */
export function googleStartUrl(target: string, nonce: string): string {
  return `${apiBaseUrl()}/mobile-auth/start?target=${encodeURIComponent(target)}&n=${encodeURIComponent(nonce)}`;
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

export type AiMode = 'chat' | 'coach';

/** `content` is the raw list of API content blocks. It is stored and sent back unchanged. */
export type AiTurnResponse =
  | { refusal: true }
  | { refusal?: undefined; content: unknown[]; stop_reason: string; usage?: unknown };

/** One relayed Claude turn. 503 `ai_not_configured` and 429 `daily_limit` arrive as ApiError with the server's code in `message`. */
export async function aiTurn(token: string, body: { mode: AiMode; messages: unknown[] }): Promise<AiTurnResponse> {
  return (await (await call('/api/v1/ai/turn', { method: 'POST', token, body })).json()) as AiTurnResponse;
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
