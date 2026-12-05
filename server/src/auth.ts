import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { bearer } from 'better-auth/plugins';
import type { AppDb } from './db/client.js';
import { account, session, user, verification } from './db/schema.js';

const DAY = 60 * 60 * 24;

export function createAuth(db: AppDb, opts: { secret: string; baseURL: string; trustedOrigins: string[]; google?: { clientId: string; clientSecret: string } }) {
  return betterAuth({
    secret: opts.secret,
    baseURL: opts.baseURL,
    trustedOrigins: [
      ...opts.trustedOrigins,
      'liftwise://',
      ...(process.env.NODE_ENV === 'production' ? [] : ['exp://']),
    ],
    database: drizzleAdapter(db, { provider: 'pg', schema: { user, session, account, verification } }),
    socialProviders: opts.google ? { google: opts.google } : undefined,
    plugins: [bearer()],
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    session: { expiresIn: 30 * DAY, updateAge: DAY },
  });
}

export type Auth = ReturnType<typeof createAuth>;
