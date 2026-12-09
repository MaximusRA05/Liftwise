# Liftwise Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the local-only Liftwise phone app: exercise library, routines with supersets, live workout logging with the radial dial, rest timer, history, PRs, progress charts, settings and backup/restore, in the Titanium style.

**Architecture:** An Expo Router app. All data lives in on-device SQLite through Drizzle ORM. Pure domain logic (units, PRs, pre-fill, superset flow, dial maths) sits in `src/domain` and is unit-tested in Node. Repositories in `src/db/repos` take a Drizzle database, so they are tested against `better-sqlite3` in Node with the same schema and migrations. The live workout is a DB row with `finishedAt = null`, and every change is written through immediately, so a killed app resumes. Every screen reads styling from one theme object (`src/theme`).

**Tech Stack:** Expo (latest SDK via `create-expo-app`), Expo Router, TypeScript, expo-sqlite + drizzle-orm (+ drizzle-kit), zustand, react-native-reanimated, react-native-gesture-handler, react-native-svg, expo-haptics, expo-blur, expo-notifications, expo-file-system, expo-sharing, expo-document-picker, expo-crypto, expo-font + @expo-google-fonts (barlow-condensed, inter, jetbrains-mono). Tests: jest-expo, @testing-library/react-native, better-sqlite3 (tests only).

**Spec:** `docs/superpowers/specs/2026-12-03-liftwise-design.md`

## Global Constraints

- Separate project at `C:\projects\Liftwise`, its own git repo. No imports from Bitewise.
- Android first; iOS must keep building.
- Offline-first: every write goes to SQLite first. No network code in Phase 1.
- Every row has a UUID `id` (`expo-crypto` `randomUUID`), `createdAt` and `updatedAt` (epoch ms), so Phase 2 sync needs no data migration. Deletes of user data that history references are soft (`deletedAt`).
- Weights are stored in **kg at full precision** and rounded only for display. Distance is stored in **meters**, time in **seconds**.
- Palette: background `#0c0c0e`, text `#ededf0`, accent `#c9ccd6`, glow `#8fa3c8` at about 25% opacity, glass fill white 5% / border white 10%. **Signal red `#ff3b30` is used ONLY for the dial needle, the field being edited and the live-recording dot.**
- Fonts: Barlow Condensed 700/800 (headlines, big numbers), Inter (UI), JetBrains Mono (HUD labels in bracket style, e.g. `[KG]`, `PREV:[80 × 8]`, `STEP:[0.5]`, `REC 42:17`, `REST:[ON]`, `SUPERSET:[A]`).
- Screens never hard-code colors or fonts; everything comes from `useTheme()`.
- Glass panels fall back to a solid `rgba(22,22,26,.85)` fill where blur is unavailable (Android).
- Defaults: rest 120 s; rest adjust ±15 s; weight step 0.5 kg / 1 lb; reps step 1; RPE 6–10 step 0.5; time step 5 s; distance step 0.1 km / 0.1 mi.
- e1RM uses Epley: `kg × (1 + reps / 30)`, and equals `kg` when `reps === 1`.

## Review Focus

1. **App killed mid-workout:** on the next launch the in-progress workout and every logged set reappear, and the timer continues from `startedAt`. → Task 9, `resumes an unfinished workout after reload`.
2. **lb user logs 225 lb, then 225 lb again:** it shows exactly `225`, and the second time is not flagged as a PR. → Task 2, `lb round-trip is exact for display`; Task 3, `equal value converted from lb is not a PR`.
3. **A finished workout is edited or deleted:** PR flags on that exercise's later sets are recomputed, so no stale or missing PRs. → Task 14, `recomputes PRs after a past set is edited`.
4. **Restore from a malformed or newer-version file:** it is rejected with a message, and existing data is untouched. → Task 16, `rejects unknown version without touching data`.
5. **A superset where one exercise has fewer sets:** the flow skips the finished exercise and starts rest after the last unfinished exercise of the round. → Task 4, `skips exercises with no sets left in the round`.

---

## File Structure

```
app/
  _layout.tsx                 fonts, GestureHandlerRootView, ThemeProvider, DbProvider, resume check
  (tabs)/_layout.tsx          tabs: Train, History, Progress, Settings
  (tabs)/index.tsx            Train: start empty, routine list, resume banner
  (tabs)/history.tsx
  (tabs)/progress.tsx
  (tabs)/settings.tsx
  workout.tsx                 live workout (full-screen modal)
  routine/[id].tsx            routine editor ('new' creates)
  exercises/index.tsx         browse / pick (param mode=pick&target=routine|workout)
  exercises/new.tsx           custom exercise
  history/[id].tsx            past workout detail + edit
  progress/[exerciseId].tsx   per-exercise chart
src/
  theme/       tokens.ts, titanium.ts, ThemeProvider.tsx
  ui/          Glass.tsx, ChromeText.tsx, GlossButton.tsx, Mono.tsx, Backdrop.tsx, CheckBox.tsx
  domain/      types.ts, units.ts, exerciseTypes.ts, metrics.ts, records.ts, prefill.ts, supersetFlow.ts, dialScale.ts, restTimer.ts
  db/          schema.ts, client.ts, DbProvider.tsx, testDb.ts, seed/exercises.json, seed.ts
  db/repos/    settings.ts, exercises.ts, routines.ts, workouts.ts
  workout/     store.ts, restStore.ts, notifications.ts
  dial/        Dial.tsx, DialSheet.tsx, RestDial.tsx
  components/  SetRow.tsx, ExerciseBlock.tsx, LineChart.tsx
  backup/      format.ts, exportData.ts, restore.ts, csv.ts
drizzle/       generated SQL migrations (+ migrations.js for expo)
```

Tests sit next to the code as `*.test.ts(x)`.

---

### Task 1: Project scaffold and tooling

**Files:**
- Create: the Expo project in `C:\projects\Liftwise` (keep the existing `docs/` and `.superpowers/`), `jest.config.js`, `.gitignore` (add `.superpowers/`), `src/smoke.test.ts`

**Interfaces:**
- Produces: `npm test` (runs jest), `npm run typecheck` (`tsc --noEmit`), `npx expo start` boots to a blank tabs screen.

- [x] **Step 1:** Run `npx create-expo-app@latest liftwise-tmp --template default`, move its contents into `C:\projects\Liftwise`, and delete the template's example screens and components. Set `app.json` `name: "Liftwise"`, `slug: "liftwise"`, `scheme: "liftwise"`, `userInterfaceStyle: "dark"`, `android.package: "site.liftwise.app"`, `ios.bundleIdentifier: "site.liftwise.app"`.
- [x] **Step 2:** `npx expo install` every runtime package from Tech Stack. `npm i -D jest jest-expo @testing-library/react-native @types/jest better-sqlite3 @types/better-sqlite3 drizzle-kit`. Jest preset `jest-expo`, with `testPathIgnorePatterns` for `/node_modules/` and `/.superpowers/`.
- [x] **Step 3:** Write `src/smoke.test.ts` asserting `expect(1 + 1).toBe(2)`. Run `npm test` → PASS.
- [x] **Step 4:** Run `npm run typecheck` → no errors. Run `npx expo start --android` (or `--web` as a quick check) → app opens.
- [x] **Step 5:** `git init`, then commit `chore: scaffold Liftwise Expo app` (including `docs/`).

---

### Task 2: Domain types, units and exercise-type config

**Files:**
- Create: `src/domain/types.ts`, `src/domain/units.ts`, `src/domain/exerciseTypes.ts`, `src/domain/metrics.ts`
- Test: `src/domain/units.test.ts`, `src/domain/exerciseTypes.test.ts`, `src/domain/metrics.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  export type ExerciseType = 'weight_reps' | 'bodyweight_reps' | 'weighted_bodyweight' | 'assisted_bodyweight' | 'duration' | 'distance_time';
  export type SetType = 'normal' | 'warmup' | 'drop' | 'failure';
  export type Unit = 'kg' | 'lb';
  export type SetField = 'kg' | 'reps' | 'rpe' | 'durationSec' | 'distanceM';
  export interface SetValues { kg: number | null; reps: number | null; rpe: number | null; durationSec: number | null; distanceM: number | null }
  export type PrKind = 'heaviest' | 'e1rm' | 'repsAtWeight' | 'mostReps' | 'leastAssist' | 'longestTime' | 'longestDistance' | 'fastestPace';
  export const EMPTY_SET: SetValues;
  ```
  `kg` means: load (weight_reps), added load (weighted_bodyweight, duration), or assistance (assisted_bodyweight).
- Produces (`units.ts`): `toKg(value: number, unit: Unit): number`, `fromKg(kg: number, unit: Unit): number`, `formatWeight(kg: number, unit: Unit): string` (max 2 decimals, trailing zeros stripped), `formatDistance(m: number, unit: Unit): string` (km or mi, 2 decimals), `formatDuration(sec: number): string` (`m:ss`, `h:mm:ss` from 1 h). Uses `1 lb = 0.45359237 kg`.
- Produces (`exerciseTypes.ts`): `TYPE_CONFIG: Record<ExerciseType, { fields: SetField[]; dialTabs: SetField[]; tabLabels: Partial<Record<SetField, string>>; hasVolume: boolean }>`. Tabs exactly as in spec §7: weight_reps `[kg,reps,rpe]` labels `KG/REPS/RPE`; bodyweight `[reps,rpe]`; weighted `[kg,reps,rpe]` with kg label `+KG`; assisted `[kg,reps,rpe]` with kg label `−KG`; duration fields `[durationSec,kg]` with tabs `[durationSec]` labelled `TIME`; distance_time `[distanceM,durationSec]` labelled `DIST/TIME`. `hasVolume` true for weight_reps and weighted_bodyweight only.
- Produces (`metrics.ts`): `e1rm(kg: number, reps: number): number`, `setVolumeKg(type: ExerciseType, s: SetValues): number` (kg×reps when `hasVolume`, else 0), `pace(s: SetValues): number | null` (sec per meter).

- [x] **Step 1: Write failing tests**
  ```ts
  test('lb round-trip is exact for display', () => {
    expect(formatWeight(toKg(225, 'lb'), 'lb')).toBe('225');
    expect(formatWeight(toKg(82.5, 'kg'), 'kg')).toBe('82.5');
  });
  test('formatDuration', () => { expect(formatDuration(84)).toBe('1:24'); expect(formatDuration(3725)).toBe('1:02:05'); });
  test('assisted tabs', () => expect(TYPE_CONFIG.assisted_bodyweight.tabLabels.kg).toBe('−KG'));
  test('duration has TIME tab only', () => expect(TYPE_CONFIG.duration.dialTabs).toEqual(['durationSec']));
  test('epley', () => { expect(e1rm(100, 1)).toBe(100); expect(e1rm(100, 10)).toBeCloseTo(133.33, 2); });
  test('no volume for bodyweight', () => expect(setVolumeKg('bodyweight_reps', { ...EMPTY_SET, reps: 10 })).toBe(0));
  test('volume', () => expect(setVolumeKg('weight_reps', { ...EMPTY_SET, kg: 80, reps: 8 })).toBe(640));
  ```
- [x] **Step 2:** `npx jest src/domain` → FAIL (modules missing).
- [x] **Step 3:** Implement the signatures above.
- [x] **Step 4:** `npx jest src/domain` → PASS.
- [x] **Step 5:** Commit `feat(domain): types, units, exercise type config, metrics`.

---

### Task 3: PR detection

**Files:**
- Create: `src/domain/records.ts`
- Test: `src/domain/records.test.ts`

**Interfaces:**
- Consumes: `ExerciseType`, `SetValues`, `PrKind`, `e1rm`, `pace` (Task 2).
- Produces:
  ```ts
  export interface Bests { heaviestKg: number | null; bestE1rm: number | null; repsAtKg: Record<string, number>; mostReps: number | null;
    leastAssistAtReps: Record<string, number>; longestSec: number | null; longestM: number | null; fastestPace: number | null }
  export const EMPTY_BESTS: Bests;
  export function detectPrs(type: ExerciseType, s: SetValues, bests: Bests): PrKind[];
  export function applyToBests(type: ExerciseType, s: SetValues, bests: Bests): Bests;
  export function computePrsForHistory(type: ExerciseType, sets: SetValues[]): PrKind[][]; // chronological, one entry per set
  ```
  Map keys in `repsAtKg` / `leastAssistAtReps` are the value rounded to 3 decimals, as a string. Comparisons use an epsilon of `1e-6` kg, so lb conversion noise never creates a PR. The first ever completed set of an exercise is **not** a PR (bests start empty → return `[]`, but still update bests). Only `normal`, `drop` and `failure` sets count; the caller filters out warm-ups.
  Kinds per type: weight_reps → heaviest, e1rm, repsAtWeight; bodyweight → mostReps; weighted → heaviest, mostReps; assisted → leastAssist (at the same reps), mostReps; duration → longestTime; distance_time → longestDistance, fastestPace.

- [x] **Step 1: Write failing tests**
  ```ts
  const s = (kg: number, reps: number) => ({ ...EMPTY_SET, kg, reps });
  test('first set is not a PR', () => expect(detectPrs('weight_reps', s(80, 8), EMPTY_BESTS)).toEqual([]));
  test('heavier is heaviest + e1rm', () => {
    const b = applyToBests('weight_reps', s(80, 8), EMPTY_BESTS);
    expect(detectPrs('weight_reps', s(82.5, 8), b)).toEqual(expect.arrayContaining(['heaviest', 'e1rm', 'repsAtWeight']));
  });
  test('equal value converted from lb is not a PR', () => {
    const b = applyToBests('weight_reps', s(toKg(225, 'lb'), 5), EMPTY_BESTS);
    expect(detectPrs('weight_reps', s(toKg(225, 'lb'), 5), b)).toEqual([]);
  });
  test('less assistance at same reps', () => {
    const b = applyToBests('assisted_bodyweight', s(30, 8), EMPTY_BESTS);
    expect(detectPrs('assisted_bodyweight', s(25, 8), b)).toContain('leastAssist');
  });
  test('faster pace', () => {
    const b = applyToBests('distance_time', { ...EMPTY_SET, distanceM: 5000, durationSec: 1500 }, EMPTY_BESTS);
    expect(detectPrs('distance_time', { ...EMPTY_SET, distanceM: 5000, durationSec: 1440 }, b)).toContain('fastestPace');
  });
  test('history recompute', () => expect(computePrsForHistory('weight_reps', [s(80, 8), s(85, 8), s(82.5, 8)])[1]).toContain('heaviest'));
  ```
- [x] **Step 2:** `npx jest src/domain/records` → FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** `npx jest src/domain/records` → PASS.
- [x] **Step 5:** Commit `feat(domain): PR detection`.

---

### Task 4: Set pre-fill and superset flow

**Files:**
- Create: `src/domain/prefill.ts`, `src/domain/supersetFlow.ts`
- Test: `src/domain/prefill.test.ts`, `src/domain/supersetFlow.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // prefill.ts — priority: last session same position → routine target same position → previous set in this workout → EMPTY_SET (rpe never pre-filled)
  export function prefillSet(position: number, lastSession: SetValues[], routineTargets: SetValues[], previousInWorkout: SetValues | null): SetValues;

  // supersetFlow.ts
  export interface FlowExercise { id: string; group: string | null; sets: { id: string; completed: boolean }[] }
  export interface Focus { exerciseId: string; setId: string }
  export function nextFocus(exs: FlowExercise[], justCompleted: Focus): Focus | null;
  export function shouldStartRest(exs: FlowExercise[], justCompleted: Focus): boolean;
  ```
  Within a group, `nextFocus` moves to the next exercise in the group (by array order) that still has an incomplete set, wrapping round by round. It skips exercises whose sets are all done. Outside a group it moves to the next incomplete set of the same exercise, then the first incomplete set of the next exercise. `shouldStartRest` is true for ungrouped exercises, and for grouped ones only when no other exercise in the group has an incomplete set in the current round (round = position index).

- [x] **Step 1: Write failing tests**
  ```ts
  test('last session wins over routine target', () =>
    expect(prefillSet(1, [v(60,10), v(80,8)], [v(70,8), v(70,8)], null)).toMatchObject({ kg: 80, reps: 8 }));
  test('routine target when no history', () => expect(prefillSet(0, [], [v(70,8)], null)).toMatchObject({ kg: 70, reps: 8 }));
  test('previous set as last resort', () => expect(prefillSet(2, [], [], v(50,12))).toMatchObject({ kg: 50, reps: 12 }));
  test('rpe never pre-filled', () => expect(prefillSet(0, [{ ...v(80,8), rpe: 8 }], [], null).rpe).toBeNull());

  // A: 2 sets, B: 3 sets, both group 'A'
  test('superset alternates', () => expect(nextFocus(ss, { exerciseId: 'A', setId: 'a1' })).toEqual({ exerciseId: 'B', setId: 'b1' }));
  test('no rest mid-round', () => expect(shouldStartRest(ss, { exerciseId: 'A', setId: 'a1' })).toBe(false));
  test('rest after round', () => expect(shouldStartRest(ssAfterB1, { exerciseId: 'B', setId: 'b1' })).toBe(true));
  test('skips exercises with no sets left in the round', () => {
    // A fully done, B has b3 left
    expect(nextFocus(ssRound3, { exerciseId: 'B', setId: 'b2' })).toEqual({ exerciseId: 'B', setId: 'b3' });
    expect(shouldStartRest(ssRound3, { exerciseId: 'B', setId: 'b2' })).toBe(true);
  });
  ```
- [x] **Step 2:** `npx jest src/domain/prefill src/domain/supersetFlow` → FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Same command → PASS.
- [x] **Step 5:** Commit `feat(domain): set pre-fill and superset flow`.

---

### Task 5: Dial scale and rest-timer maths

**Files:**
- Create: `src/domain/dialScale.ts`, `src/domain/restTimer.ts`
- Test: `src/domain/dialScale.test.ts`, `src/domain/restTimer.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface DialScale { step: number; mid: number; major: number; labelEvery: number; min: number; max: number; decimals: number }
  export function dialScale(field: SetField, unit: Unit, plateStepKg?: number): DialScale; // values in DISPLAY units
  export function snap(value: number, scale: DialScale): number;            // clamp + round to step
  export function valueFromDrag(start: number, dxPx: number, pxPerStep: number, scale: DialScale): number; // dragging left increases (needle fixed, ticks move)
  export function ticksBetween(a: number, b: number, scale: DialScale): number; // step ticks crossed, for haptics

  export function restRemaining(endsAt: number, now: number): number;       // seconds, never < 0
  export function adjustRest(endsAt: number, now: number, deltaSec: number): number; // new endsAt, remaining never below 0
  export function restProgress(totalSec: number, remainingSec: number): number; // 0..1 for the 240° arc
  ```
  Scales: kg → step `plateStepKg ?? 0.5`, mid 2.5, major 5, labels 10, 0–500; lb → step 1, mid 5, major 10, labels 20, 0–1100; reps → 1/5/10/10, 0–100; rpe → 0.5/1/1/1, 6–10; durationSec → 5/15/30/60, 0–7200; distanceM shown in km or mi → 0.1/0.5/1/1, 0–100.

- [x] **Step 1: Write failing tests**
  ```ts
  test('kg scale', () => expect(dialScale('kg', 'kg')).toMatchObject({ step: 0.5, mid: 2.5, major: 5, labelEvery: 10 }));
  test('lb scale', () => expect(dialScale('kg', 'lb')).toMatchObject({ step: 1, mid: 5, major: 10, labelEvery: 20 }));
  test('rpe clamps 6..10', () => { const s = dialScale('rpe', 'kg'); expect(snap(11, s)).toBe(10); expect(snap(5, s)).toBe(6); expect(snap(7.3, s)).toBe(7.5); });
  test('drag left increases', () => expect(valueFromDrag(80, -28, 14, dialScale('kg', 'kg'))).toBe(81));
  test('ticks crossed', () => expect(ticksBetween(80, 82.5, dialScale('kg', 'kg'))).toBe(5));
  test('rest +15 / -15 floor', () => { expect(adjustRest(100_000, 90_000, 15)).toBe(115_000); expect(restRemaining(adjustRest(100_000, 90_000, -15), 90_000)).toBe(0); });
  ```
- [x] **Step 2:** `npx jest src/domain/dialScale src/domain/restTimer` → FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Same command → PASS.
- [x] **Step 5:** Commit `feat(domain): dial scale and rest timer math`.

---

### Task 6: Theme and UI primitives

**Files:**
- Create: `src/theme/tokens.ts`, `src/theme/titanium.ts`, `src/theme/ThemeProvider.tsx`, `src/ui/Glass.tsx`, `src/ui/ChromeText.tsx`, `src/ui/GlossButton.tsx`, `src/ui/Mono.tsx`, `src/ui/Backdrop.tsx`, `src/ui/CheckBox.tsx`; modify `app/_layout.tsx` (load fonts, wrap in `GestureHandlerRootView` + `ThemeProvider`)
- Test: `src/theme/titanium.test.ts`, `src/ui/Glass.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  export interface Theme { name: string;
    color: { bg: string; text: string; textDim: string; accent: string; accentInk: string; glow: string; signal: string; glassFill: string; glassBorder: string; glassFallback: string; gridLine: string };
    font: { display: string; displayHeavy: string; ui: string; uiBold: string; mono: string };
    radius: { sm: number; md: number; lg: number; pill: number };
    chrome: string[];          // gradient stops for ChromeText
    glowOpacity: number; blurIntensity: number }
  export const titanium: Theme;
  export function ThemeProvider(p: { theme?: Theme; children: React.ReactNode }): JSX.Element;
  export function useTheme(): Theme;
  ```
  UI: `<Glass style? fallback?>` (BlurView, or a View with `glassFallback` on Android / when `fallback` is true), `<ChromeText size>` (react-native-svg text with a linear gradient from `theme.chrome`), `<GlossButton label onPress variant="primary"|"ghost">`, `<Mono>` (JetBrains Mono text), `<Backdrop>` (bg + one blurred glow circle top-right at `glowOpacity` + grid fading out by 60% height), `<CheckBox checked onPress>`.
  The chrome gradient copies the mockup: `['#ffffff','#d4d4da','#7c7c86','#e6e6ea']`.

- [x] **Step 1: Write failing tests**
  ```ts
  test('signal red only in signal token', () => {
    const reds = Object.entries(titanium.color).filter(([, v]) => v.toLowerCase().includes('ff3b30'));
    expect(reds.map(([k]) => k)).toEqual(['signal']);
  });
  test('palette values', () => expect(titanium.color).toMatchObject({ bg: '#0c0c0e', text: '#ededf0', accent: '#c9ccd6' }));
  test('Glass uses solid fallback when asked', () => {
    const { getByTestId } = render(<ThemeProvider><Glass fallback testID="g" /></ThemeProvider>);
    expect(StyleSheet.flatten(getByTestId('g').props.style).backgroundColor).toBe('rgba(22,22,26,.85)');
  });
  ```
- [x] **Step 2:** `npx jest src/theme src/ui` → FAIL.
- [x] **Step 3:** Implement. Android uses the fallback unless `Platform.OS === 'ios'`.
- [x] **Step 4:** `npx jest src/theme src/ui` → PASS. Put a temporary "PUSH DAY" ChromeText + Glass + GlossButton on the home screen, run the app, and compare it to `titanium-dial.html` by eye. Then remove the temporary screen.
- [x] **Step 5:** Commit `feat(theme): Titanium theme and UI primitives`.

---

### Task 7: Database schema, client, settings

**Files:**
- Create: `src/db/schema.ts`, `drizzle.config.ts`, `drizzle/` (generated), `src/db/client.ts`, `src/db/DbProvider.tsx`, `src/db/testDb.ts`, `src/db/repos/settings.ts`; modify `app/_layout.tsx` (run migrations before rendering)
- Test: `src/db/repos/settings.test.ts`

**Interfaces:**
- Produces (`schema.ts`, all ids `text` UUID, all times `integer` ms):
  - `exercises`: id, name, type, equipment, muscle, isCustom (bool), restSec (nullable), createdAt, updatedAt, deletedAt
  - `routines`: id, name, position, createdAt, updatedAt, deletedAt
  - `routineExercises`: id, routineId, exerciseId, position, supersetGroup (nullable text), restSec (nullable)
  - `routineSets`: id, routineExerciseId, position, setType, kg, reps, durationSec, distanceM (targets, nullable)
  - `workouts`: id, routineId (nullable), name, startedAt, finishedAt (nullable), note, createdAt, updatedAt
  - `workoutExercises`: id, workoutId, exerciseId, position, supersetGroup, restSec
  - `workoutSets`: id, workoutExerciseId, position, setType, kg, reps, rpe, durationSec, distanceM, completed (bool), completedAt (nullable), prs (text JSON `PrKind[]`, default `'[]'`)
  - `settings`: key (pk), value (text JSON)
  - Child rows of routines/workouts are cascade-deleted by FK.
- Produces: `type Db = BaseSQLiteDatabase<'sync', any, typeof schema>`; `openDb(): Db` (expo-sqlite, `PRAGMA foreign_keys=ON`); `createTestDb(): Db` (better-sqlite3 `:memory:` + `migrate` from `drizzle/`); `useDb(): Db`.
- Produces (`settings.ts`): `interface Settings { unit: Unit; defaultRestSec: number; plateStepKg: number; haptics: boolean }`, `DEFAULT_SETTINGS = { unit: 'kg', defaultRestSec: 120, plateStepKg: 0.5, haptics: true }`, `getSettings(db): Settings`, `updateSettings(db, patch: Partial<Settings>): Settings`.

- [x] **Step 1: Write failing tests**
  ```ts
  test('defaults', () => expect(getSettings(createTestDb())).toEqual(DEFAULT_SETTINGS));
  test('update persists', () => { const db = createTestDb(); updateSettings(db, { unit: 'lb' }); expect(getSettings(db).unit).toBe('lb'); });
  ```
- [x] **Step 2:** `npx jest src/db` → FAIL.
- [x] **Step 3:** Write the schema, then `npx drizzle-kit generate` (dialect sqlite, driver expo). Implement the client, test DB and settings repo.
- [x] **Step 4:** `npx jest src/db` → PASS. Run the app → it starts with no migration errors.
- [x] **Step 5:** Commit `feat(db): schema, migrations, settings`.

---

### Task 8: Exercise library

**Files:**
- Create: `src/db/seed/exercises.json`, `src/db/seed.ts`, `src/db/repos/exercises.ts`, `app/exercises/index.tsx`, `app/exercises/new.tsx`
- Test: `src/db/repos/exercises.test.ts`

**Interfaces:**
- Consumes: `Db`, `createTestDb` (Task 7), `ExerciseType` (Task 2).
- Produces:
  ```ts
  export interface Exercise { id: string; name: string; type: ExerciseType; equipment: string; muscle: string; isCustom: boolean; restSec: number | null }
  export function seedExercises(db: Db): void;                     // idempotent; seeded ids are stable slugs e.g. 'bench-press-barbell'
  export function listExercises(db: Db, q?: { search?: string; muscle?: string; equipment?: string }): Exercise[]; // excludes deleted, sorted by name
  export function getExercise(db: Db, id: string): Exercise | null; // includes deleted (history needs them)
  export function createExercise(db: Db, input: Omit<Exercise, 'id' | 'isCustom'>): Exercise;
  export function deleteExercise(db: Db, id: string): void;        // soft delete, custom only
  ```
  Seed: about 200 common exercises covering all six types. At least 10 each of bodyweight and assisted/weighted variants, plus planks/holds and cardio (run, row, bike, ski erg). Muscles: chest, back, shoulders, biceps, triceps, legs, glutes, core, full body, cardio. Equipment: barbell, dumbbell, machine, cable, bodyweight, kettlebell, band, other.
  Screens: a search field plus muscle and equipment filter chips; rows show the name in Inter and the muscle in Mono. `mode=pick` allows multi-select and returns ids through `router.back()` with params. "New exercise" has name, type, equipment and muscle.

- [x] **Step 1: Write failing tests**
  ```ts
  test('seed is idempotent', () => { const db = createTestDb(); seedExercises(db); seedExercises(db); expect(listExercises(db).length).toBeGreaterThanOrEqual(150); });
  test('every type is seeded', () => { const db = createTestDb(); seedExercises(db);
    const types = new Set(listExercises(db).map(e => e.type)); expect(types.size).toBe(6); });
  test('search is case-insensitive', () => { /* seed; */ expect(listExercises(db, { search: 'BENCH' }).length).toBeGreaterThan(0); });
  test('deleted custom stays readable for history', () => { const e = createExercise(db, {...}); deleteExercise(db, e.id);
    expect(listExercises(db).find(x => x.id === e.id)).toBeUndefined(); expect(getExercise(db, e.id)?.name).toBe(e.name); });
  ```
- [x] **Step 2:** `npx jest src/db/repos/exercises` → FAIL.
- [x] **Step 3:** Implement the repo and seed. Call `seedExercises` after migrations in `_layout.tsx`. Build both screens.
- [x] **Step 4:** Tests PASS. In the app: search "squat", filter Legs, create a custom exercise, and see it listed.
- [x] **Step 5:** Commit `feat: exercise library`.

---

### Task 9: Workout repo and live-workout store

**Files:**
- Create: `src/db/repos/workouts.ts`, `src/workout/store.ts`
- Test: `src/db/repos/workouts.test.ts`, `src/workout/store.test.ts`

**Interfaces:**
- Consumes: Tasks 2–4, 7, 8.
- Produces (`workouts.ts`):
  ```ts
  export interface WSet extends SetValues { id: string; position: number; setType: SetType; completed: boolean; completedAt: number | null; prs: PrKind[] }
  export interface WExercise { id: string; exercise: Exercise; position: number; supersetGroup: string | null; restSec: number | null; sets: WSet[] }
  export interface Workout { id: string; routineId: string | null; name: string; startedAt: number; finishedAt: number | null; note: string; exercises: WExercise[] }
  export function startWorkout(db: Db, from: { name?: string }, now: number): Workout; // empty workout; routines add their own starter in Task 13
  export function getActiveWorkout(db: Db): Workout | null;  // finishedAt null; at most one
  export function getWorkout(db: Db, id: string): Workout | null;
  export function addExercise(db: Db, workoutId: string, exerciseId: string): WExercise; // one pre-filled set
  export function removeExercise(db: Db, workoutExerciseId: string): void;
  export function setSuperset(db: Db, workoutExerciseIds: string[], group: string | null): void;
  export function addSet(db: Db, workoutExerciseId: string): WSet;  // pre-filled
  export function removeSet(db: Db, setId: string): void;
  export function updateSet(db: Db, setId: string, patch: Partial<SetValues & { setType: SetType }>): void;
  export function completeSet(db: Db, setId: string, now: number): WSet; // sets completed + prs from detectPrs vs all prior completed non-warmup sets of that exercise
  export function uncompleteSet(db: Db, setId: string): void;
  export function finishWorkout(db: Db, id: string, now: number): void; // drops sets never completed; deletes the workout if nothing was completed
  export function discardWorkout(db: Db, id: string): void;
  export function lastSessionSets(db: Db, exerciseId: string, excludeWorkoutId?: string): SetValues[];
  export function listWorkouts(db: Db, limit: number, before?: number): Workout[]; // finished, newest first
  export function deleteWorkout(db: Db, id: string): void;
  export function recomputePrs(db: Db, exerciseId: string): void; // uses computePrsForHistory over every completed set chronologically
  export function workoutStats(w: Workout): { volumeKg: number; sets: number; prs: number };
  ```
- Produces (`store.ts`, zustand): `useWorkout` with `{ workout: Workout | null; load(db): void; start(db, from): void; act<K>(db, fn: (db) => void): void /* run a repo call then reload */ ; focus: Focus | null; setFocus(f: Focus | null): void }`. The store keeps no state of its own that isn't in SQLite.

- [x] **Step 1: Write failing tests**
  ```ts
  test('addExercise pre-fills from last session', ...);   // finish one workout with 80×8, start again, add bench → set 1 = 80×8
  test('completeSet flags PR against earlier workouts only', ...);
  test('warm-up sets never PR', ...);
  test('finish drops incomplete sets; empty workout is deleted', ...);
  test('only one active workout', () => { startWorkout(db, {}, 1); expect(() => startWorkout(db, {}, 2)).toThrow('active workout exists'); });
  test('resumes an unfinished workout after reload', () => {
    const db = createTestDb(); seedExercises(db);
    const w = startWorkout(db, { name: 'Push Day' }, 1000); const we = addExercise(db, w.id, 'bench-press-barbell');
    completeSet(db, we.sets[0].id, 2000);
    useWorkout.setState({ workout: null }); useWorkout.getState().load(db);
    expect(useWorkout.getState().workout?.exercises[0].sets[0].completed).toBe(true);
    expect(useWorkout.getState().workout?.startedAt).toBe(1000);
  });
  test('stats', ...);                                                 // 80×8 + 82.5×8 completed → volume 1300, sets 2
  ```
- [x] **Step 2:** `npx jest src/db/repos/workouts src/workout` → FAIL.
- [x] **Step 3:** Implement. Do every multi-row write in `db.transaction`.
- [x] **Step 4:** Same command → PASS.
- [x] **Step 5:** Commit `feat: workout repository and live workout store`.

---

### Task 10: Live workout screen

**Files:**
- Create: `app/workout.tsx`, `src/components/ExerciseBlock.tsx`, `src/components/SetRow.tsx`; modify `app/(tabs)/index.tsx` (Start empty workout button, resume banner), `app/_layout.tsx` (on launch, if `getActiveWorkout` → show the resume banner)
- Test: `src/components/SetRow.test.tsx`

**Interfaces:**
- Consumes: `useWorkout` (Task 9), `TYPE_CONFIG` (Task 2), theme/UI (Task 6), `nextFocus` / `shouldStartRest` (Task 4).
- Produces: `<SetRow set exerciseType unit prev onPressField(field) onToggle onLongPress />` (the long-press menu changes set type W/D/F or deletes). `<ExerciseBlock wex unit onPressField(setId, field) ...>`. The workout screen exposes `onPressField` for Task 11 and `onSetCompleted(focus)` for Task 11/12.
  Layout follows `titanium-dial.html` (left phone): header with `REC mm:ss` (red dot, Mono) and FINISH (GlossButton); ChromeText workout name; three glass stat tiles (volume, sets, PRs); per exercise a Glass card with the Barlow name, Mono column headers derived from `TYPE_CONFIG[type].fields`, rows, `+ ADD SET`. Superset groups get a shared left bracket and `SUPERSET:[A]`. The PR badge on a set is a small outlined accent tag `PR`. The ✓ logs pre-filled values in one tap (`completeSet`). The PREV column shows `lastSessionSets` at the same position. "Add exercise" opens `exercises?mode=pick&target=workout`. Discard asks for confirmation.

- [x] **Step 1: Write failing test** — `SetRow` for `duration` renders columns `TIME` and `+KG` and no `REPS`; pressing ✓ calls `onToggle`; a completed set with `prs: ['heaviest']` shows `PR`.
- [x] **Step 2:** `npx jest src/components/SetRow` → FAIL.
- [x] **Step 3:** Implement the components and the screen.
- [x] **Step 4:** Test PASS. In the app: start an empty workout, add bench press and plank, log sets with ✓, force-quit the app, reopen → resume banner → same state. Finish → appears nowhere active.
- [x] **Step 5:** Commit `feat: live workout screen`.

---

### Task 11: Radial dial and dial sheet

**Files:**
- Create: `src/dial/Dial.tsx`, `src/dial/DialSheet.tsx`; modify `app/workout.tsx` (open the sheet from `onPressField`, then `LOG SET` → `completeSet` + `nextFocus`)
- Test: `src/dial/DialSheet.test.tsx`

**Interfaces:**
- Consumes: `dialScale`, `snap`, `valueFromDrag`, `ticksBetween` (Task 5); `TYPE_CONFIG`; units; `updateSet`, `completeSet`.
- Produces:
  ```ts
  <Dial value={number} scale={DialScale} onChange={(v: number) => void} haptics={boolean} testID? />
  <DialSheet visible exerciseType unit initialField set prev onChange(patch: Partial<SetValues>) onNext() onLog() onClose() />
  ```
  Dial: react-native-svg arc (radius about 300, center below the view), ticks drawn only within ±(visible range) of the value, needle and triangle fixed at the top center in `theme.color.signal`, horizontal fade mask at the edges, four corner brackets. Pan gesture with Reanimated on the UI thread, using `valueFromDrag` with about 14 px per step. On release, snap with a ~180 ms ease-out. Call `Haptics.selectionAsync()` once per tick crossed (throttled to 1 per 16 ms) when haptics are on. Tapping the big ChromeText readout opens a numeric `TextInput` (keyboard fallback). Has an accessibility role of adjustable with increment/decrement actions of one step.
  Sheet: Glass bottom sheet with a handle; Mono tabs from `TYPE_CONFIG[type].dialTabs` / `tabLabels`, active one in brackets `[KG]`; meta row `PREV:[80 × 8]` `STEP:[0.5]` and the delta versus prev (`+2.5`); actions `REPS →` (next tab; on the last tab it reads `DONE`) and `LOG SET`. The edited field in the row is outlined in signal red while the sheet is open.

- [x] **Step 1: Write failing tests**
  ```ts
  test('tabs follow exercise type', () => { render(<DialSheet exerciseType="assisted_bodyweight" .../>); expect(screen.getByText('[−KG]')).toBeTruthy(); expect(screen.getByText('REPS')).toBeTruthy(); });
  test('keyboard fallback sets exact value', () => { /* tap readout, type 83.75, submit */ expect(onChange).toHaveBeenCalledWith({ kg: 83.75 }); });
  test('accessibility increment adds one step', () => { fireEvent(screen.getByTestId('dial'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } }); expect(onChange).toHaveBeenCalledWith(83); });
  test('lb display converts back to kg', ...);   // unit lb, keyboard 225 → onChange({ kg: toKg(225,'lb') })
  ```
- [x] **Step 2:** `npx jest src/dial` → FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Tests PASS. On a real Android phone: dragging is smooth with no frame drops visible, haptics tick, `LOG SET` moves focus correctly in a superset.
- [x] **Step 5:** Commit `feat: radial dial input`.

---

### Task 12: Rest timer

**Files:**
- Create: `src/workout/restStore.ts`, `src/workout/notifications.ts`, `src/dial/RestDial.tsx`; modify `app/workout.tsx`
- Test: `src/workout/restStore.test.ts`

**Interfaces:**
- Consumes: `restRemaining`, `adjustRest`, `restProgress` (Task 5); `shouldStartRest` (Task 4); `getSettings` (Task 7).
- Produces: zustand `useRest` with `{ endsAt: number | null; totalSec: number; start(sec, now): void; adjust(delta, now): void; skip(): void }`. The rest length is `wex.restSec ?? exercise.restSec ?? settings.defaultRestSec`. It is persisted in the settings table under key `activeRest`, so it survives a kill. `scheduleRestDone(endsAt): Promise<string>` / `cancelRestDone(id)` use expo-notifications ("Rest over — next: Bench Press 82.5 kg × 8").
  RestDial follows `titanium-dial.html` (right phone): 240° arc, a tick every 2 s, major ticks every 30 s with Mono `m:ss` labels, remaining ticks bright and elapsed ticks at 12% opacity, signal-red needle at the remaining position, big ChromeText `1:24`, `REST:[ON]`, `−15S · · · +15S` (drag left/right adjusts by 15 s), SKIP, and a glass "NEXT:[SET 3 / 4]" card. Shown as a compact glass bar at the bottom of the workout screen; tap to expand. Heavy haptic when it ends.

- [x] **Step 1: Write failing tests** — start(120, 0) → remaining at 30_000 = 90; adjust(+15) → 105; skip → endsAt null; state survives `useRest` re-creation from the settings row.
- [x] **Step 2:** `npx jest src/workout/restStore` → FAIL.
- [x] **Step 3:** Implement. After `completeSet`, if `shouldStartRest` is true, call `useRest.start`.
- [x] **Step 4:** Tests PASS. On the phone: log a set, the timer runs, background the app, and the notification fires at 0.
- [x] **Step 5:** Commit `feat: rest timer`.

---

### Task 13: Routines

**Files:**
- Create: `src/db/repos/routines.ts`, `app/routine/[id].tsx`; modify `src/db/repos/workouts.ts` (add `startWorkoutFromRoutine`), `app/(tabs)/index.tsx` (routine list with Start / Edit, drag to reorder)
- Test: `src/db/repos/routines.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface RoutineExercise { id: string; exercise: Exercise; position: number; supersetGroup: string | null; restSec: number | null; targets: (SetValues & { setType: SetType })[] }
  export interface Routine { id: string; name: string; position: number; exercises: RoutineExercise[] }
  export function listRoutines(db: Db): Routine[];
  export function getRoutine(db: Db, id: string): Routine | null;
  export function saveRoutine(db: Db, r: Omit<Routine, 'id' | 'position'> & { id?: string }): Routine; // replaces children in one transaction
  export function deleteRoutine(db: Db, id: string): void;   // soft
  export function reorderRoutines(db: Db, ids: string[]): void;
  export function routineFromWorkout(db: Db, workoutId: string, name: string): Routine; // "Save as routine" after finishing
  ```
  export function startWorkoutFromRoutine(db: Db, routineId: string, now: number): Workout; // in workouts.ts: copies exercises, groups, rest and set count; values via prefillSet(position, lastSessionSets, targets, previous)
  Editor: ChromeText name field, exercises as glass cards with target sets (weight/reps/time/distance per type; optional), rest per exercise, reorder, select 2+ → "Superset" groups them (letters A, B, C… assigned in order).

- [x] **Step 1: Write failing tests** — save then get round-trips groups and targets; saving again with fewer exercises removes the old children; `routineFromWorkout` copies completed sets as targets; starting a workout from a routine with no history pre-fills from the targets.
- [x] **Step 2:** `npx jest src/db/repos/routines` → FAIL.
- [x] **Step 3:** Implement the repo and screens. Add "Save as routine" to the finish summary.
- [x] **Step 4:** Tests PASS. In the app: create "Push Day" with a bench + dips superset, start it, and the superset flow works.
- [x] **Step 5:** Commit `feat: routines with supersets`.

---

### Task 14: History and PR recompute

**Files:**
- Create: `app/(tabs)/history.tsx`, `app/history/[id].tsx`; modify `src/db/repos/workouts.ts` (edit path calls `recomputePrs`)
- Test: `src/db/repos/workouts.history.test.ts`

**Interfaces:**
- Consumes: `listWorkouts`, `getWorkout`, `updateSet`, `deleteWorkout`, `recomputePrs` (Task 9); `ExerciseBlock` (Task 10, with `editable` prop).
- Produces: `editFinishedSet(db, setId, patch): void` and `deleteWorkout` both call `recomputePrs` for every affected exercise.
  History list: infinite scroll by `before`; each card shows the date (Mono), name (Barlow), duration, volume, sets, PR count, and exercise names. Detail: the same blocks as the live screen, read-only until "Edit"; Delete with confirm.

- [x] **Step 1: Write failing tests**
  ```ts
  test('recomputes PRs after a past set is edited', () => {
    // W1: 80×8 ; W2: 85×8 (PR heaviest) ; edit W1 to 90×8 → W2 set loses 'heaviest', W1 set has no PR (first ever)
  });
  test('deleting a workout restores PRs to later sets', ...); // W1 90, W2 85, W3 88 → delete W1 → W2 not PR (first), W3 'heaviest'
  ```
- [x] **Step 2:** `npx jest src/db/repos/workouts.history` → FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Tests PASS. In the app: edit an old set, and the PR badges update.
- [x] **Step 5:** Commit `feat: history with edit and PR recompute`.

---

### Task 15: Progress charts

**Files:**
- Create: `src/components/LineChart.tsx`, `src/db/repos/progress.ts`, `app/(tabs)/progress.tsx`, `app/progress/[exerciseId].tsx`
- Test: `src/db/repos/progress.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Metric = 'best' | 'e1rm' | 'volume' | 'reps' | 'duration' | 'distance' | 'pace';
  export function metricsFor(type: ExerciseType): Metric[]; // weight_reps: best,e1rm,volume; bodyweight: reps; weighted: best,reps,volume; assisted: best(least assist),reps; duration: duration; distance_time: distance,pace
  export function exerciseSeries(db: Db, exerciseId: string, metric: Metric): { t: number; v: number }[]; // one point per finished workout
  export function weeklySummary(db: Db, weeks: number, now: number): { weekStart: number; workouts: number; volumeKg: number }[]; // Monday-based, includes empty weeks
  <LineChart data unitLabel /> // react-native-svg, accent line, signal-red dot only on the latest point, Mono axis labels
  ```
  Progress tab: weekly bars (workouts per week and volume, last 12 weeks) and a list of exercises the user has done. Detail: metric chips and the chart, plus records (best values with dates).

- [x] **Step 1: Write failing tests** — e1rm series picks the best set per workout; weeklySummary returns 12 entries with zero-filled weeks; assisted `best` is the minimum assistance.
- [x] **Step 2:** `npx jest src/db/repos/progress` → FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Tests PASS. The charts render in the app with seeded sample workouts.
- [x] **Step 5:** Commit `feat: progress charts`.

---

### Task 16: Settings, backup export and restore

**Files:**
- Create: `src/backup/format.ts`, `src/backup/exportData.ts`, `src/backup/restore.ts`, `src/backup/csv.ts`, `app/(tabs)/settings.tsx`
- Test: `src/backup/backup.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const BACKUP_VERSION = 1;
  export interface BackupV1 { app: 'liftwise'; version: 1; exportedAt: number; settings: Settings; exercises: Row[]; routines: Row[]; routineExercises: Row[]; routineSets: Row[]; workouts: Row[]; workoutExercises: Row[]; workoutSets: Row[] }
  export function buildBackup(db: Db, now: number): BackupV1;          // raw rows incl. soft-deleted; excludes an active workout
  export function parseBackup(text: string): { ok: true; data: BackupV1 } | { ok: false; error: string }; // checks app, version, required arrays, FK integrity
  export function restoreBackup(db: Db, data: BackupV1): void;        // one transaction: wipe all tables, insert all rows
  export function workoutsCsv(db: Db, unit: Unit): string;            // one row per completed set: date,workout,exercise,set,type,weight,reps,rpe,duration,distance
  ```
  Settings screen: unit kg/lb, default rest (dial, TIME scale), plate step (0.5 / 1 / 1.25 / 2.5 kg), haptics toggle, "Export backup (.json)", "Export CSV" (expo-file-system + expo-sharing), "Restore from backup" (expo-document-picker → parse → confirm "This replaces all data on this phone" → restore → reload the store).

- [x] **Step 1: Write failing tests**
  ```ts
  test('round-trip', () => { /* seed + one workout → buildBackup → restore into fresh db → buildBackup equal except exportedAt */ });
  test('rejects unknown version without touching data', () => {
    const db = withOneWorkout(); const r = parseBackup(JSON.stringify({ app: 'liftwise', version: 2 }));
    expect(r.ok).toBe(false); expect(listWorkouts(db, 10)).toHaveLength(1);
  });
  test('rejects malformed json', () => expect(parseBackup('{oops').ok).toBe(false));
  test('rejects dangling foreign key', ...);
  test('csv has header and kg→lb conversion', () => expect(workoutsCsv(db, 'lb').split('\n')[1]).toContain(',225,'));
  ```
- [x] **Step 2:** `npx jest src/backup` → FAIL.
- [x] **Step 3:** Implement. Restore is refused while a workout is active.
- [x] **Step 4:** Tests PASS. On the phone: export, wipe app data, restore, and history is back.
- [x] **Step 5:** Commit `feat: settings, backup and restore`.

---

### Task 17: Final pass

- [x] **Step 1:** `npm test` → all PASS; `npm run typecheck` → clean; `npx expo lint` → clean.
- [x] **Step 2:** On an Android device, walk through every spec §7 feature, timing a set log from the ✓ (one tap). Check: no hard-coded colors (`grep -rn "#[0-9a-fA-F]\{6\}" app src --include=*.tsx` → only `src/theme`).
- [x] **Step 3:** Build an APK with `npx expo run:android --variant release` (or EAS preview) → it installs and runs.
- [x] **Step 4:** Commit `chore: phase 1 complete`.
