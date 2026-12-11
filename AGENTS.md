This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

better-sqlite3 is pinned to 12.11.1 (test-only); 13.x segfaults on Windows/Node 22.12.

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in the root `app/` directory — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) in `src/`, outside `app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Liftwise: project map

Local-first workout logger (Expo SDK 58, Expo Router, TypeScript). Spec: `docs/superpowers/specs/2026-12-03-liftwise-design.md`. Plan: `docs/superpowers/plans/2026-12-03-liftwise-phase1.md`.

**Layers (each only calls the one below):**
- `app/`: screens. `_layout.tsx` boots: open DB, migrate, seed, restore the active workout, load fonts. `(tabs)/` holds the 4 tabs. `workout.tsx` is the live session (fullScreenModal).
- `src/ui`, `src/components`, `src/dial`, `src/navigation`: UI building blocks. `GlassTabBar` is the custom floating tab bar. Tab screens pad their bottom with `useTabBarSpace()`.
- `src/workout/`: zustand stores. `useWorkout` caches the active workout. Every write goes through `act(db, fn)`, which runs the repo call and then reloads from SQLite. `useRest` is the rest timer, persisted in settings.
- `src/db/repos/`: the only place that reads or writes the DB. It uses drizzle's sync API (`.all()`/`.get()`/`.run()`, no await).
- `src/exercises/`: picker cards and detail helpers. `catalog.json` + `catalog.ts` hold static per-exercise details (media id, target, secondary muscles, steps) for the 1,324 exercises of exercises-dataset (MIT; media is (c) Gym visual). Demo GIFs are never committed: `ExerciseDemo` loads them from GitHub raw and expo-image caches them. Seed ids are `ds-<dataset id>`; `src/db/seed/legacyIds.json` lists the old 230 ids, which `seedExercises` hides when nothing references them (updatedAt stays 0, so never pushed). Regenerate with `node --experimental-strip-types scripts/import-exercises.mjs`; the mapping lives in `src/domain/exerciseMapping.ts`.
- `src/db/`: `schema.ts` (8 tables, UUID ids, `createdAt`/`updatedAt`, soft deletes for Phase 2 sync), `client.ts`, migrations in `drizzle/`.
- `src/domain/`: pure rules with no React and no DB (PRs, prefill, superset flow, units, dial scale). `exerciseTypes.ts` `TYPE_CONFIG` drives per-type fields, dial tabs and volume.
- `src/ai/`: the AI coach. `agent.ts` is the loop (append only, tools run locally against SQLite, one `tool_result` message per assistant message), `tools.ts` the tool handlers, `useCoach.ts` the store and real transport, `coachNote.ts` the post-workout comment. Chats and notes are local-only tables (`aiChats`, `aiMessages`, `aiProposals`, `coachNotes`, no sync). The server side is `server/src/ai/` plus `POST /api/v1/ai/turn` (owns the prompts and tool schemas, daily limit in `aiUsage`; needs `ANTHROPIC_API_KEY` or `OPENROUTER_API_KEY`; `AI_PROVIDER` picks, the OpenRouter client translates Anthropic-format history). Pure rules live in `src/domain/aiTools.ts`.
- `src/backup/`: versioned JSON export/restore (validate fully before writing, one transaction) and CSV.

**Design:** read `DESIGN.md` before any UI work. It defines the Titanium look, color roles, type, spacing scale, motion and haptics rules.

**Rules:**
- SQLite is the source of truth. Never keep state only in memory.
- Colors and fonts come only from `useTheme()`. Hex values live only in `src/theme/titanium.ts` (a test enforces this). Signal red is only for the dial needle, the edited field and the REC dot.
- Weights are stored in kg at full precision and rounded only for display.
- Only fully supported libraries (no experimental deps). Prisma was rejected for Drizzle.
- **Tests cover logic and data only.** Write tests for `src/domain`, `src/db` (repos, migrations), `src/backup` and the `src/workout` stores, because a bug there corrupts saved workouts. DB tests use `createTestDb()` (better-sqlite3 in memory).
- **No screen or component tests.** Don't write render tests (RNTL) for screens or UI components, and don't add tests for UI work. Check UI by eye in the browser instead. Put any logic a screen needs in `src/domain` (or a repo) and test it there.

**Web:** `metro.config.js` adds the `wasm` asset and COOP/COEP headers (SharedArrayBuffer). On web the DB lives in browser storage (OPFS) and only one tab can open it at a time. On device it is in the app sandbox (`files/SQLite/liftwise.db`).

**Android build on Windows:** `npx expo run:android` fails on the 260-char path limit (C++ object paths). Build with the init script instead, from `android/` in Git Bash: `JAVA_HOME="$LOCALAPPDATA/Android/jdk-17" LW_CXX_STAGING="C:/projects/Liftwise/.c" ./gradlew.bat app:installDebug -x lint -x test -PreactNativeArchitectures=arm64-v8a --init-script ../scripts/short-cxx.gradle`, then `npx expo start --dev-client`. First run `npx expo prebuild --platform android` if `android/` is missing. Run `./gradlew.bat --stop` afterwards to free RAM.

**Running:** `npx expo start --web` (browser), `npx expo run:android` (device; needs JDK 17 via `JAVA_HOME`), `npx jest`, `npx tsc --noEmit`. `npx expo lint` regenerates `eslint.config.js` when it is missing (run it again to actually lint).

## Code Readability & Scalability

- Use clear, descriptive variable and parameter names (`workoutExercise`, `database`, `state`, `error`, `prev`). Avoid cryptic 1–2 letter abbreviations (`wex`, `d`, `s`, `u`, `m`, `k`, `x`) outside trivial math or loop indices.
- Keep screen files in `app/` focused on layout and wiring. Extract distinct sub-views (e.g., `WorkoutSummary`) into `src/components/`, and pure or feature helpers into `src/domain/` or the feature module (`src/workout/helpers.ts`, etc.).
- Avoid duplicating timers, hooks, or state logic across components — extract a shared hook or helper instead.

## Visual & Design Proposals

- When proposing UI/UX changes, new screens, or interactive components, always offer 2–3 concrete design options (layout, motion, haptics, Titanium look).
- When the user wants to see and feel how it looks before coding, generate a quick interactive HTML/CSS preview (or use the superpowers visual companion) so they can inspect it in a browser.

## Working with subagents

- Do the task yourself in this session when it is small or straightforward.
- When there is a lot of work (e.g., many files or independent tasks), delegate to subagents using cheap, fast models (Hydrogen Low, Sonnet Low, Haiku Low). Choose the cheapest model that can do the job well.
- Give a subagent a complete written brief (spec path, files to read, rules, checks to run), because it starts without this conversation.

## Git

- When work on a branch is finished and the checks pass, merge it into `main` and push `main` to origin. Don't offer a pull request or a keep-the-branch option. Then delete the merged branch with `git branch -d`.
- Never force-push.
