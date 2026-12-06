import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { createApp } from '../src/routes';
import { createAuth } from '../src/auth';
import type { AppDb } from '../src/db/client';
import type { AiClient } from '../src/ai/client';
import * as schema from '../src/db/schema';

export async function setup(
  opts: { google?: { clientId: string; clientSecret: string }; ai?: AiClient; aiDailyTurns?: number } = {},
) {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: './drizzle' });
  const appDb = db as unknown as AppDb;
  const auth = createAuth(appDb, {
    secret: 'test-secret-test-secret-test-secret-123',
    baseURL: 'http://localhost:3000',
    trustedOrigins: [],
    google: opts.google,
  });
  const app = createApp({ db: appDb, auth, trustedOrigins: [], ai: opts.ai, aiDailyTurns: opts.aiDailyTurns });
  let n = 0;

  async function signUp(): Promise<string> {
    n++;
    const res = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `u${n}@example.com`, password: 'password123', name: `User ${n}` }),
    });
    const token = res.headers.get('set-auth-token');
    if (!token) throw new Error(`no token: ${res.status} ${await res.text()}`);
    return token;
  }

  function post(token: string | null, path: string, body: unknown, raw = false) {
    return app.request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: raw ? (body as string) : JSON.stringify(body),
    });
  }

  async function sync(token: string, req: { since?: number; rows?: unknown[]; deletes?: unknown[] }) {
    const res = await post(token, '/api/v1/sync', { since: 0, rows: [], deletes: [], ...req });
    return { status: res.status, body: (await res.json()) as any };
  }

  return { db, app, signUp, post, sync };
}

export const row = (id: string, updatedAt: number, data: Record<string, unknown> = { v: updatedAt }, tbl = 'exercises') => ({
  tbl,
  id,
  updatedAt,
  data,
});
export const del = (id: string, deletedAt: number, tbl = 'exercises') => ({ tbl, id, deletedAt });
