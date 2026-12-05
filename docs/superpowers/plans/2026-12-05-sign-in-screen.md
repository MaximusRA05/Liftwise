# Sign-in Screen with Google Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a full-screen sign-in (chrome LIFTWISE wordmark, Continue with Google, then email),
offered once on first launch and opened from Settings, with Google working on the server and the app.

**Architecture:**
- **Server:** better-auth turns on the Google provider when its env vars are present, and adds a
  `/mobile-auth` hand-off page that sends the browser-flow token back to the app.
- **App, logic:** pure helpers go in `src/sync/`. `useAccount` gains `signInWithGoogle`.
- **App, UI:** a new `app/sign-in.tsx` modal and an `app/auth-callback.tsx` route. Settings shows a
  "Sign in to back up" row instead of the email form.

**Tech Stack:**
- Hono, better-auth and vitest with PGlite on the server.
- Expo SDK 58, Expo Router and zustand in the app, tested with jest.
- `@react-native-google-signin/google-signin` and `expo-web-browser`.

**Spec:** `docs/superpowers/specs/2026-12-05-sign-in-screen-design.md`. Background:
`docs/superpowers/specs/2026-12-05-phase2-backend-design.md`.
Bitewise's working Google flow is the reference:
- `C:\projects\Bitewise\mobile\src\lib\auth.tsx`, from `signInWithGoogleBrowser` to `signInWithGoogle`;
- `C:\projects\Bitewise\src\lib\auth.ts`.

Copy the approach, never import from Bitewise.

## Global Constraints

- **Dependencies:** none new except `@react-native-google-signin/google-signin`, installed with
  `npx expo install`. `expo-web-browser` and `expo-linking` are already installed.
- **Colors and fonts** come only from `useTheme()`, and hex values only from `src/theme/titanium.ts`.
  - The one exception is the four Google "G" brand colours. They go in `titanium.ts` as a `brand.google`
    group, so the existing hex test still passes.
  - Signal red is not used. Error text is dim.
- **Tests cover logic only.** Write no render tests.
- **Check before done:** run `npx tsc --noEmit`, `npx jest` and `npx expo lint` (0 errors) in the
  root, and `npx tsc --noEmit` and `npx vitest run` in `server/`.
- **Google is optional everywhere.** With no `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` or
  `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, nothing crashes. The button shows
  "Google sign-in isn't set up yet."
- **Copy:**
  - The subtitle is "YOUR LIFTS, ON EVERY PHONE".
  - The buttons are "Continue with Google" and "Sign in with email" (or "Create account" in sign-up mode).
  - The links are "New here? Create account", "Have an account? Sign in" and "Not now".
  - The Settings row reads "Sign in to back up".
- **Git:** work on branch `feature/sign-in-screen`. When done and checked, merge into `main`, push
  and delete the branch (AGENTS.md). Never force-push.
- **Files to leave alone:** `eslint.config.js` and `server/.env.example`. The user deleted the latter
  locally, so leave it out of commits too.

## Review Focus

1. **The browser flow returns a token to the wrong place.** `/mobile-auth` must only redirect to
   `liftwise://…` or to a trusted web origin, never to an arbitrary `redirect` parameter. That would
   be an open redirect that leaks the session token. Covered by Task 1's test.
2. **The user cancels the Google picker or closes the browser.** Nothing changes, and no error text
   appears. The store's `signInWithGoogle` returns quietly. Covered by Task 2's `googleOutcome` test.
3. **The first-launch offer re-appears.** It must show at most once per device, even when the user
   kills the app on the sign-in screen. The flag is set when the screen is shown, not when it is
   dismissed. Covered by Task 2's `shouldOfferSignIn` test.
4. **A callback URL with no token, or a garbled one** shows "Couldn't finish Google sign-in" and stays
   signed out. Covered by Task 2's `parseAuthCallback` test.
5. **Signing in with Google on a phone that already has data** follows the same merge path as email
   (`adoptUser`). Nothing is dropped, and sync starts afterwards. Reuse `enter` in `useAccount`, which
   Task 2 does.

---

### Task 1: Server — Google provider and the `/mobile-auth` hand-off

**Files:**
- Modify: `server/src/config.ts`, `server/src/auth.ts`, `server/src/app.ts`, `server/.env` docs in
  `server/README.md`
- Create: `server/src/handoff.ts`
- Test: `server/test/google.test.ts`

**Interfaces:**
- Produces:
  - `Config` gains `google?: { clientId: string; clientSecret: string }`.
  - `readConfig` sets it only when both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set.
  - `handoffTarget(nonceTarget: string | null, trustedOrigins: string[]): string | null`, in
    `server/src/handoff.ts`. It returns the URL to send the browser to, or `null` when the target is
    not allowed.
  - **Route `GET /mobile-auth?target=<url>`:**
    - It reads the session from the request (cookie, set by the OAuth callback) and redirects (302) to
      `<target>?token=<session token>`.
    - It returns 400 when `handoffTarget` refuses the target, and redirects to `<target>?error=1` when
      there is no session.
  - **The app calls** `POST /api/auth/sign-in/social` with one of two bodies:
    - `{ provider: 'google', idToken: { token } }` for native Android;
    - `{ provider: 'google', callbackURL: '/mobile-auth?target=<enc>', disableRedirect: true }` for the
      browser flow, which returns `{ url }`.

- [ ] **Step 1: Write the failing tests** in `server/test/google.test.ts`:

```ts
import { readConfig } from '../src/config';
import { handoffTarget } from '../src/handoff';
import { setup } from './helpers';

const base = { DATABASE_URL: 'x', BETTER_AUTH_SECRET: 's'.repeat(32), BETTER_AUTH_URL: 'http://localhost:3000' };

test('google is off without both env vars', () => {
  expect(readConfig({ ...base }).google).toBeUndefined();
  expect(readConfig({ ...base, GOOGLE_CLIENT_ID: 'id' }).google).toBeUndefined();
  expect(readConfig({ ...base, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'sec' }).google)
    .toEqual({ clientId: 'id', clientSecret: 'sec' });
});

test('handoff allows the app scheme and trusted web origins only', () => {
  const trusted = ['http://localhost:8081'];
  expect(handoffTarget('liftwise://auth-callback', trusted)).toBe('liftwise://auth-callback');
  expect(handoffTarget('http://localhost:8081/auth-callback', trusted)).toBe('http://localhost:8081/auth-callback');
  expect(handoffTarget('https://evil.example/steal', trusted)).toBeNull();
  expect(handoffTarget('javascript:alert(1)', trusted)).toBeNull();
  expect(handoffTarget(null, trusted)).toBeNull();
});

test('GET /mobile-auth refuses an untrusted target', async () => {
  // use the existing setup() from test/helpers.ts
  const { app } = await setup();
  const res = await app.request('/mobile-auth?target=' + encodeURIComponent('https://evil.example/'));
  expect(res.status).toBe(400);
});

test('GET /mobile-auth without a session redirects with error=1', async () => {
  const { app } = await setup();
  const res = await app.request('/mobile-auth?target=' + encodeURIComponent('liftwise://auth-callback'));
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe('liftwise://auth-callback?error=1');
});
```

`liftwise://` also accepts `exp://` and `exp+liftwise://` targets outside production, because the
dev client deep-links with those. Add one assertion for `exp://192.168.1.5:8081/--/auth-callback`
being allowed when `NODE_ENV !== 'production'`.

- [ ] **Step 2: Run** `cd server && npx vitest run test/google.test.ts`. Expected: FAIL (no `handoff.ts`, and `google` is undefined).
- [ ] **Step 3: Implement.**
  - `readConfig`: the optional `google` field.
  - `createAuth`: add `socialProviders: config.google ? { google: { clientId, clientSecret } } : undefined`, and add `'liftwise://'` (plus `'exp://'` outside production) to `trustedOrigins`.
  - `handoff.ts`: parse the URL with the `URL` class and allow:
    - protocol `liftwise:`;
    - protocols `exp:` and `exp+liftwise:` outside production;
    - an http(s) origin that is in `trustedOrigins`.
  - The route in `app.ts`: use `auth.api.getSession({ headers })` and read `session.session.token`.
- [ ] **Step 4: Run** `npx vitest run` (all) and `npx tsc --noEmit`. Expected: every test passes, including the 9 existing ones, and tsc is clean.
- [ ] **Step 5: README.** Add the Google steps from the spec's "User steps":
  - redirect URI `<BETTER_AUTH_URL>/api/auth/callback/google`;
  - the Android client for `site.liftwise.app` with the SHA-1;
  - the env vars `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- [ ] **Step 6: Commit** `feat(server): google sign-in and mobile-auth hand-off`

### Task 2: App logic — helpers, API and the store's `signInWithGoogle`

**Files:**
- Create: `src/sync/signInFlow.ts`, `src/sync/google.ts`
- Modify: `src/sync/api.ts`, `src/sync/useAccount.ts`, `app.json` (google-signin plugin, if its docs require one)
- Test: `src/sync/signInFlow.test.ts`

**Interfaces:**
- Consumes: Task 1's endpoints (above).
- Produces:
  - In `src/sync/signInFlow.ts` (pure, no React or Expo imports):
    - `shouldOfferSignIn(status: AccountStatus, offered: boolean): boolean` is true only when
      `status === 'signedOut' && !offered`.
    - `parseAuthCallback(url: string): { token: string } | { error: true }`.
    - `type GoogleOutcome = 'signedIn' | 'cancelled' | 'notConfigured' | { error: string }`.
    - `googleOutcome(code: unknown): GoogleOutcome` maps google-signin error codes:
      - `SIGN_IN_CANCELLED`, `IN_PROGRESS` and a closed browser (`'cancel'`/`'dismiss'`) → `'cancelled'`;
      - `10`/`'10'`/`'DEVELOPER_ERROR'` → `{ error: "Google sign-in isn't set up for this build (SHA-1 not registered)." }`;
      - `PLAY_SERVICES_NOT_AVAILABLE` → `{ error: 'Google Play Services is not available on this device.' }`;
      - anything else → `{ error: 'Google sign-in failed.' }`.
  - Device-only settings key `signInOffered` (boolean), with `getSignInOffered(db)` and
    `setSignInOffered(db)` in `src/sync/state.ts`. It is not a synced key.
  - `api.signInWithGoogleIdToken(idToken: string)` and
    `api.googleAuthUrl(target: string): Promise<string>`. Both use the same token and user handling as
    `signIn`.
  - In `src/sync/google.ts` (platform glue, untested):
    `getGoogleIdToken(): Promise<{ idToken: string } | GoogleOutcome>`, for Android native only.
  - `useAccount.signInWithGoogle(db: Db): Promise<void>`, which:
    - **on Android** gets the idToken, then `enter(db, () => api.signInWithGoogleIdToken(token))`;
    - **elsewhere** gets `googleAuthUrl(Linking.createURL('auth-callback'))`, then
      `WebBrowser.openAuthSessionAsync(url, returnUrl)` (on web, `window.location.assign(url)`), then
      `parseAuthCallback`, then `enter` with the token. To enter with a known token, add a small
      `api.userForToken(token)` that calls `getMe`.
    - Sets `lastError` from `googleOutcome`, except for `'cancelled'`, which changes nothing.
    - Uses `'notConfigured'` when `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is unset (native) or the server
      answers 404/400 for the provider. The message is "Google sign-in isn't set up yet."
  - `useAccount.completeGoogleCallback(db: Db, url: string): Promise<void>` is for the web
    `auth-callback` route.

- [ ] **Step 1: Write the failing tests** in `src/sync/signInFlow.test.ts`:

```ts
import { shouldOfferSignIn, parseAuthCallback, googleOutcome } from './signInFlow';
import { createTestDb } from '../db/testDb';
import { getSignInOffered, setSignInOffered } from './state';
import { collectChanges } from './engine';

test('offer sign-in once, only when signed out', () => {
  expect(shouldOfferSignIn('signedOut', false)).toBe(true);
  expect(shouldOfferSignIn('signedOut', true)).toBe(false);
  expect(shouldOfferSignIn('signedIn', false)).toBe(false);
  expect(shouldOfferSignIn('loading', false)).toBe(false);
});

test('the offered flag persists and is not a synced setting', () => {
  const db = createTestDb();
  expect(getSignInOffered(db)).toBe(false);
  setSignInOffered(db);
  expect(getSignInOffered(db)).toBe(true);
  // collectChanges must not include it
  expect(collectChanges(db, 0).rows.some((r) => r.id === 'signInOffered')).toBe(false);
});

test('callback url parsing', () => {
  expect(parseAuthCallback('liftwise://auth-callback?token=abc.def')).toEqual({ token: 'abc.def' });
  expect(parseAuthCallback('http://localhost:8081/auth-callback?token=a%2Bb')).toEqual({ token: 'a+b' });
  expect(parseAuthCallback('liftwise://auth-callback?error=1')).toEqual({ error: true });
  expect(parseAuthCallback('liftwise://auth-callback')).toEqual({ error: true });
  expect(parseAuthCallback('not a url')).toEqual({ error: true });
});

test('google error codes map to outcomes', () => {
  expect(googleOutcome('SIGN_IN_CANCELLED')).toBe('cancelled');
  expect(googleOutcome('cancel')).toBe('cancelled');
  expect(googleOutcome('dismiss')).toBe('cancelled');
  expect(googleOutcome(10)).toEqual({ error: "Google sign-in isn't set up for this build (SHA-1 not registered)." });
  expect(googleOutcome('PLAY_SERVICES_NOT_AVAILABLE')).toEqual({ error: 'Google Play Services is not available on this device.' });
  expect(googleOutcome('weird')).toEqual({ error: 'Google sign-in failed.' });
});
```

- [ ] **Step 2: Run** `npx jest src/sync/signInFlow`. Expected: FAIL, "Cannot find module './signInFlow'".
- [ ] **Step 3: Install** with `npx expo install @react-native-google-signin/google-signin`. Check its Expo config-plugin requirement in Expo SDK 58's docs (`https://docs.expo.dev/guides/google-authentication/`), and add the plugin to `app.json` if they require it.
- [ ] **Step 4: Implement** the helpers, the state flag, the API functions, `google.ts` and the store actions. In `google.ts`, load the native module with a guarded `require` on Android only, as Bitewise does, so web and jest never load it.
- [ ] **Step 5: Run** `npx jest`, `npx tsc --noEmit` and `npx expo lint`. Expected: every test passes, and tsc and lint have 0 errors.
- [ ] **Step 6: Commit** `feat: google sign-in flow and helpers`

### Task 3: UI — sign-in screen, callback route, Settings row and the first-launch offer

**Files:**
- Create: `app/sign-in.tsx`, `app/auth-callback.tsx`, `src/ui/GoogleG.tsx` (the four-colour G as `react-native-svg` paths, with colours from `brand.google`)
- Modify:
  - `src/theme/titanium.ts` (the `brand.google` colours);
  - `app/_layout.tsx` (register the `sign-in` modal and `auth-callback` routes, plus the first-launch offer);
  - `app/(tabs)/settings.tsx` (replace the signed-out email form with the "Sign in to back up ›" row);
  - `DESIGN.md` (a short "Sign-in screen" note).

**Interfaces:**
- Consumes:
  - `useAccount().signIn`, `signUp`, `signInWithGoogle`, `completeGoogleCallback`, `status` and `lastError`;
  - `shouldOfferSignIn`, `getSignInOffered` and `setSignInOffered` (Task 2);
  - `ChromeText`, `Metal`, `Glass`, `GlossButton` and `useTheme` (existing).

- [ ] **Step 1: Sign-in screen** (`app/sign-in.tsx`), laid out to match the spec and mockup B:
  - "‹ SETTINGS" back at the top-left (`router.back()`).
  - A centred `ChromeText` "LIFTWISE" (about 52) with the mono dim subtitle.
  - At the bottom, in this order:
    - a chrome `Metal` pill, "Continue with Google", with `GoogleG` on a small dark disc at the left;
    - the "OR" divider;
    - the email and password fields;
    - the primary email button;
    - the mode toggle link;
    - "Not now".
  - The form is disabled while a request runs. `lastError` shows as dim text. Wrap the content in
    `KeyboardAvoidingView`.
  - When `status` becomes `'signedIn'`, call `router.back()`.
- [ ] **Step 2: Callback route** (`app/auth-callback.tsx`, used on web): on mount, call `completeGoogleCallback(db, window.location.href)`, then `router.replace('/(tabs)/settings')`.
- [ ] **Step 3: Settings.**
  - When signed out, the Account card shows one pressable row, "Sign in to back up ›", which runs
    `router.push('/sign-in')`. Remove the inline email form and its state.
  - When signed in, leave it unchanged.
- [ ] **Step 4: First-launch offer.** In `_layout.tsx`, after `restore()` finishes:
  - if `shouldOfferSignIn(status, getSignInOffered(db))`, call `setSignInOffered(db)` and then
    `router.push('/sign-in')`;
  - never while a workout is active.
- [ ] **Step 5: Verify.** Run `npx tsc --noEmit`, `npx jest` and `npx expo lint`, expecting them clean and green. Check by eye in the browser (`npx expo start --web`, with the server running from `server/` via `npm run dev`):
  - the first launch shows the screen once;
  - "Not now" returns to the app;
  - a reload doesn't show it again;
  - the Settings row opens it;
  - email sign-up and sign-in work;
  - with no Google env, the Google button shows "Google sign-in isn't set up yet."

  The user's own browser tab may hold the OPFS DB lock. If it does, report that and skip the eye check.
- [ ] **Step 6: Commit** `feat: sign-in screen with google`, then merge into `main`, push and delete the branch.
