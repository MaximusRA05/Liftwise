# Phase 2: Liftwise backend (design)

**Intent.** The phone's workouts must outlive the phone. Phase 2 adds a Liftwise account, a cloud copy
of everything, and restore on a new phone. Logging stays offline-first. The phone never waits on the
network to log a set, and sync runs in the background (main spec §8).

The user asked to "just build it", so every choice below is a builder call, recorded here.

## Goals, non-goals, anti-goals

- **Goals:**
  - Sign up and sign in with email and a password.
  - Every local change reaches the cloud.
  - A new phone that signs in gets all the history back.
  - Two phones on one account converge.
  - The account can be deleted with its data, because the Play Store requires it.
- **Non-goals:**
  - Google sign-in (it can be added later through better-auth).
  - Password reset by email, since there's no email sender yet.
  - Live updates between devices; sync happens on events, not over a socket.
  - Bitewise integration (Phase 3).
- **Anti-goals:**
  - A workout is lost through sync.
  - Logging gets slower or blocks on the network.
  - One user can read or overwrite another user's rows.
  - The server needs a migration every time the app's tables change.

## Approaches

- **A · Generic row store (picked).**
  - The server keeps one table, `sync_rows`, with these columns:
    - `userId`, `tbl`, `id`
    - `updatedAt`, `deletedAt`
    - `rev`
    - `data jsonb`
  - The server validates the envelope and stays out of workout logic.
  - App schema changes need no server migration.
  - Phase 3 can still query workouts and sets through `jsonb`.
- B · Mirror every app table in Postgres. This gives typed columns, but every app migration would
  need a matching server migration, and both sides would have to ship in lockstep.
- C · Upload the backup JSON file. This is the simplest option, but it is whole-file
  last-write-wins, so two phones overwrite each other.

## Stack

- **Folder:** `server/` in this repo, with its own `package.json` and `tsconfig.json`. The app's
  root tsconfig and jest exclude it.
- **Framework:** Hono, deployed on Vercel, where Bitewise already runs. A Node entry point runs it
  locally.
- **Database:** Neon Postgres through `@neondatabase/serverless` (Pool, which supports
  transactions), with Drizzle ORM and drizzle-kit migrations. Tests use PGlite, an in-memory Postgres.
- **Auth:** better-auth with these pieces:
  - the Drizzle adapter;
  - `emailAndPassword` with a minimum of 8 characters;
  - the `bearer` plugin, since the phone sends `Authorization: Bearer <token>`;
  - `deleteUser` enabled;
  - 30-day sessions, the same as Bitewise.

## Sync protocol (`POST /api/v1/sync`, bearer auth)

**Request:**
```
{ since: number, rows: Row[], deletes: Tombstone[] }
```
- `Row` is `{ tbl, id, updatedAt, data }`.
- `Tombstone` is `{ tbl, id, deletedAt }`.

**Response:**
```
{ rev: number, more: boolean, rows: Row[], deletes: Tombstone[] }
```
It holds everything the user's account has changed after `since`, up to 1000 entries. While `more`
is true, the client asks again with `since = rev`.

**Server rules.** Each request runs in one transaction and first locks the user's `sync_users` row,
so two phones can't interleave revs.
- An incoming row wins when the stored entry is missing, or when
  `incoming.updatedAt >= max(stored.updatedAt, stored.deletedAt)`.
- An incoming tombstone wins when `deletedAt >= stored.updatedAt`. The row's data is cleared and
  the tombstone is kept.
- Every winning write takes `rev = nextval('sync_rev')`. Losing writes are ignored, and the client
  picks up the winning version on its next pull.
- `tbl` must be one of the synced tables.
- `id` is at most 64 characters, and a request carries at most 500 entries.
- `userId` always comes from the session, never from the body.

A deleted parent removes its children on every phone, even children edited later elsewhere (delete wins).

**Synced tables:**
- `exercises`
- `routines`
- `routineExercises`
- `routineSets`
- `workouts`
- `workoutExercises`
- `workoutSets`
- `settings`, limited to the user setting keys: unit, defaultRestSec, plateStepKg and haptics. The
  rest timer and the sync state stay on the device.

## Client

- **Deletes:** a SQLite migration adds `syncTombstones(tbl, id, deletedAt)` and triggers on every
  synced table:
  - `AFTER DELETE` records a tombstone. Foreign-key cascades fire it too, so deleting a workout also
    tombstones its exercises and sets.
  - `AFTER INSERT` clears that id's tombstone, so a restored row is not deleted again.
- **Push:** send rows with `updatedAt >= pushedAt` and tombstones with `deletedAt >= pushedAt`, in
  batches of 500. `pushedAt` is the time the collection started.
- **Pull:**
  - Rows are applied parents first.
  - A row is upserted only when it is newer than the local row and newer than any local tombstone.
  - A row whose parent is missing is skipped, so no foreign-key failure can abort the pull.
  - Tombstones are applied children first.
- **Sync state:** kept in the `settings` table under the key `sync`: `{ userId, since, pushedAt }`.
  `getSettings` ignores the key.
  - A restore from backup resets `pushedAt` to 0, so the whole restored set is pushed again.
- **When it syncs:**
  - at launch;
  - when the app comes back to the foreground;
  - after a workout finishes;
  - on "Sync now".
  - Never while a workout is in progress. The live workout store is the only in-memory copy, and a
    pull must not change data under it.
- **Token:** stored in `expo-secure-store` on the phone and `localStorage` on web, the same as
  Bitewise.
- **The API URL** comes from `EXPO_PUBLIC_API_URL`. In development it defaults to the dev machine
  on port 3000.
- **Settings tab, Account section:**
  - Signed out: an email and password form with Sign in and Create account.
  - Signed in: the email, "Synced N min ago" or the last error, and Sync now, Sign out and
    Delete account. Delete account uses an `ActionMenu` confirm.
  - Signing out keeps the local data.
  - Signing in with a different account than this phone last synced with merges the phone's data
    into that account. This is the builder's call: data is never dropped, and a fresh phone has
    nothing to merge.

## Tests (logic only, project rule)

- **Server (vitest + PGlite):**
  - sign up, then sync;
  - push and pull round trip;
  - last write wins for rows and tombstones;
  - users can't see each other's rows;
  - paging;
  - input validation;
  - deleting an account removes its rows.
- **App (jest + `createTestDb`):**
  - triggers record tombstones, including cascades;
  - changes are collected since `pushedAt`;
  - pull application: ordering, skipping older rows, orphans, tombstones;
  - a full round between two local databases through a fake server.

## Left to the builder

Error retry and backoff timing, the exact layout of the Account section, and the Vercel config
details.

## Deployment (user steps)

1. Create a Neon project (or a branch) for Liftwise.
2. Create a Vercel project with root `server/`.
3. Set `DATABASE_URL`, `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` on Vercel.
4. Run the migrations.
5. Set `EXPO_PUBLIC_API_URL` for app builds.
