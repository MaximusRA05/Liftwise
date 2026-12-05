# Liftwise server

Hono + better-auth + Drizzle on Neon Postgres. Deploys to Vercel.

## Local dev

1. `cp .env.example .env` and fill in `DATABASE_URL` (a Neon database), `BETTER_AUTH_SECRET` (`openssl rand -base64 32`) and `BETTER_AUTH_URL=http://localhost:3000`.
2. `npm install`
3. `npm run db:migrate`
4. `npm run dev` serves http://localhost:3000.

Tests (in-memory PGlite, no database needed): `npm test`. Typecheck: `npm run typecheck`.

## Deploy

1. Create a Neon project (or a branch of an existing one) and copy its pooled connection string.
2. Run the migrations against it: `DATABASE_URL=<neon url> npm run db:migrate`.
3. Create a Vercel project from this repo with Root Directory `server`.
4. Set env vars: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (the Vercel URL) and optionally `TRUSTED_ORIGINS`.
5. Deploy, then set `EXPO_PUBLIC_API_URL` to the Vercel URL in the app's environment.
