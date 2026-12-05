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

## Google sign-in (optional)

Without the two env vars below, Google is simply off and email sign-in keeps working.

1. In Google Cloud, create a NEW project named "Liftwise" (not the Bitewise one) with its own consent screen named Liftwise. Create a Web OAuth client with the redirect URIs `https://liftwise-neon.vercel.app/api/auth/callback/google` and `http://localhost:3000/api/auth/callback/google`.
2. Create an Android OAuth client for package `site.liftwise.app` with the build's SHA-1.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (the Web client) on Vercel and in `server/.env`.
4. Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (the same Web client id) in the app's environment.

`GET /mobile-auth/start?target=<url>&n=<nonce>` starts the browser flow and `GET /mobile-auth` (which needs the `lw_handoff` cookie it set) hands the session token and nonce back to the app. It only redirects to `liftwise://`, `exp://` (non-production) or a trusted web origin.
