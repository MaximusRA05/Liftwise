# Sign-in screen with Google (short design)

**Intent.** The user wants a "Continue with Google" button and a proper sign-in screen. Liftwise
still works fully without an account, because signing in only turns on backup and sync (Phase 2
design). Option B was picked from the mockup (`.superpowers/brainstorm/13056-1796488871/content/auth-page.html`).

## Approaches

- A · Form inside the Settings Account card. This is what exists now. Not picked: it's hard to find.
- **B · Full sign-in screen (picked).** A chrome LIFTWISE wordmark, Continue with Google first,
  email below, and "Not now".
- C · A bottom sheet from a Settings row. Not picked.

## Design

- **Route:** `app/sign-in.tsx`, a modal screen with "‹ Settings" back.
  - The wordmark is `ChromeText` "LIFTWISE", with the mono dim subtitle "YOUR LIFTS, ON EVERY PHONE".
  - **Continue with Google:** a brushed-chrome pill (`Metal`), with Google's standard four-colour
    "G" on a small dark disc at the left, as Google's branding rules require.
  - An "OR" divider, then email and password fields and "Sign in with email".
  - A link line: "New here? Create account" (it switches the same form to sign-up) · "Not now".
  - Errors are dim text, never red.
- **When it shows:**
  - **First launch:** once, after boot, if the user is signed out and the device-only settings key
    `signInOffered` is unset. Setting the key on show means it never nags.
  - **Settings, signed out:** the Account card shows one row, "Sign in to back up ›", which opens
    the screen.
  - **Settings, signed in:** unchanged (email, sync status, Sync now, Sign out, Delete account).
  - The email form in the Settings card is removed.
- **Google on Android:** native, copying Bitewise's working flow.
  - `@react-native-google-signin/google-signin` (the Expo-documented library, and the same version
    line as Bitewise). Configure it with `webClientId = EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, show the
    account picker, and get an `idToken`.
  - `POST /api/auth/sign-in/social` with `{ provider: 'google', idToken: { token } }`. The bearer
    token comes back in `set-auth-token`, the same as email.
  - DEVELOPER_ERROR gets a clear message: "this build's SHA-1 isn't registered in Google Cloud".
- **Google on web and iOS:** the browser OAuth flow, the same as Bitewise.
  - `POST /api/auth/sign-in/social` with `disableRedirect`.
  - Open the returned URL in an auth session (`expo-web-browser`, or a page redirect on web).
  - Google returns to the server, which ends on a server hand-off page, `GET /mobile-auth`. That page
    redirects to `liftwise://auth-callback?token=…` (`Linking.createURL`), and on web to the app
    origin's `/auth-callback`. A small `app/auth-callback.tsx` route stores the token.
- **Server:**
  - Add `socialProviders.google` only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set, as
    Bitewise does. Without them the button shows "Google sign-in isn't set up on this server".
  - Add the `/mobile-auth` hand-off route, and add `liftwise://` and dev origins to `trustedOrigins`.
- **Tests (logic only):**
  - **Server:** the Google provider is off without env vars, `/mobile-auth` builds the correct
    redirect, and an untrusted redirect target is refused.
  - **App:** the pure helpers, which are the first-launch decision and the callback-URL token
    parsing.

## User steps (once)

In the existing Bitewise Google Cloud project, create:
- a Web OAuth client, with redirect URI `https://liftwise-neon.vercel.app/api/auth/callback/google`
  plus `http://localhost:3000/...` for dev;
- an Android OAuth client for package `site.liftwise.app` with the build's SHA-1.

Then set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on Vercel and in `server/.env`, and set
`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` for the app.

## Left to the builder

The exact spacing, the keyboard handling on the email form, and the button press states (per DESIGN.md).
