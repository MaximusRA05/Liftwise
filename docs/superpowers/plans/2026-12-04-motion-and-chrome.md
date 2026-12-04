# Brushed Chrome + App-wide Motion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the flat silver gloss with light brushed chrome, and carry the liquid-titanium motion into the live workout (PR moment), the rest timer (GO), the charts, History and Settings.

**Architecture:** A `Metal` SVG layer, with seeded grain from a pure `grainLines`, replaces `Gloss` on primary surfaces. Every rule the motion needs goes in `src/domain` or a store with tests: `isPrMoment`, rest-done hydration, polyline length and a first-time gate. Screens and components only animate, using the existing kit (`LIQUID_EASE`, `LIQUID_MS`, `SHEEN_MS`, `useSquash`, `Sheen`, `stretchFrame`).

**Tech Stack:** Expo SDK 58, Reanimated 4.7 (shared values, `useAnimatedProps`, layout animations), react-native-svg 15 (`LinearGradient`, `RadialGradient`), zustand, jest with `createTestDb()`.

**Spec:** `docs/superpowers/specs/2026-12-04-motion-and-chrome-design.md`. Read it fully, including the "Answers to the builder check" section. The mockups it names are in `.superpowers/brainstorm/20504-1796396472/content/`. Open them in a browser to see the target motion.

## Global Constraints

- Easing `LIQUID_EASE` (`Easing.bezier(0.3, 0.7, 0.2, 1)`), `LIQUID_MS` = 300, `SHEEN_MS` = 420, all from `src/ui/liquid.ts`. Don't redefine them.
- No bounce, wobble or overshoot past the resting shape. Nothing loops or pulses (GO is static).
- Colors and fonts only via `useTheme()`. No hex or `rgba()` outside `src/theme/titanium.ts` (`titanium.test.ts` enforces it).
- Signal red is only for the dial needle, the edited field and the REC dot. The PR moment and GO use no red.
- No new dependencies. Use reanimated, react-native-svg and expo-haptics only.
- Haptic calls follow `getSettings(db).haptics` and end with `.catch(() => undefined)`.
- Motion always plays (`ReduceMotion.Never` is already set). Don't add reduce-motion branches.
- Tests cover logic and data only (`src/domain`, `src/db`, `src/workout` stores). **No render, screen or component tests.**
- DB writes go through repos with drizzle's sync API. SQLite is the source of truth.
- Every animation can be interrupted by the next tap. Nothing blocks logging a set.
- Before each commit: `npx jest`, `npx tsc --noEmit`, `npx expo lint`. All must be clean.
- Commit messages end with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01Tj5JHNLKwHYMcFbFKc4tox
  ```

## Review Focus

- **Rapid double-tick on a set** (tick, untick, tick within 300 ms): the PR moment plays at most once per real completion. Unticking removes the badge at once, and the row ends in the correct done or not-done color. *Pinned in Task 3:* `isPrMoment` returns false for completed → completed and for completed → not completed.
- **App killed during GO, reopened 20 minutes later:** no GO, no buzz, and a clean idle bar. *Pinned in Task 5:* the hydrate test at `endsAt + 15 min + 1 ms` clears.
- **Rest ends while the bar is expanded:** GO replaces the dial face in place. The expanded height then collapses to the GO bar, with no jump. Check by eye in Task 6.
- **Workout with one data point, or none, on Progress:** the line draw must not divide by zero, and the glow point still scales in. *Pinned in Task 7:* `polylineLength` of 0 or 1 points is 0.
- **Switching units (KG ↔ LB) quickly in Settings:** the chip pill retargets mid-move from its current shape (`stretchFrame`'s `fromWidth`) and ends on the last tapped chip. Check by eye in Task 9. `stretchFrame` is already tested for retargeting.

---

## Phase 1: Brushed chrome

### Task 1: `grainLines`, the seeded brush grain

**Files:**
- Create: `src/domain/grain.ts`
- Test: `src/domain/grain.test.ts`

**Interfaces:**
- Produces: `export interface GrainLine { y: number; opacity: number; light: boolean }` and `export function grainLines(seed: number, height: number, density?: number): GrainLine[]`. `density` is lines per px of height, default 0.8. `opacity` is in [0.02, 0.12]. `light` marks a white streak (true) or a dark one (false). Lines are sorted by `y`, and every `y` is in [0, height].

- [ ] **Step 1: Write the failing tests**

```ts
import { grainLines } from './grain';

test('same seed gives the same lines', () => {
  expect(grainLines(4, 40)).toEqual(grainLines(4, 40));
});
test('different seeds give different lines', () => {
  expect(grainLines(4, 40)).not.toEqual(grainLines(5, 40));
});
test('every line is inside the height and opacity range, sorted by y', () => {
  const lines = grainLines(4, 40);
  expect(lines.length).toBe(Math.round(40 * 0.8));
  lines.forEach((l, i) => {
    expect(l.y).toBeGreaterThanOrEqual(0);
    expect(l.y).toBeLessThanOrEqual(40);
    expect(l.opacity).toBeGreaterThanOrEqual(0.02);
    expect(l.opacity).toBeLessThanOrEqual(0.12);
    if (i > 0) expect(l.y).toBeGreaterThanOrEqual(lines[i - 1].y);
  });
});
test('mixes light and dark streaks', () => {
  const lines = grainLines(4, 40);
  expect(lines.some((l) => l.light)).toBe(true);
  expect(lines.some((l) => !l.light)).toBe(true);
});
test('zero or negative height gives no lines', () => {
  expect(grainLines(4, 0)).toEqual([]);
  expect(grainLines(4, -5)).toEqual([]);
});
```

- [ ] **Step 2: Run** `npx jest src/domain/grain.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `grainLines` with a small seeded PRNG (mulberry32), no `Math.random`.
- [ ] **Step 4: Run** `npx jest src/domain/grain.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: seeded brush grain for chrome`.

### Task 2: `Metal` layer, metal tokens, and replacing `Gloss`

**Files:**
- Modify: `src/theme/tokens.ts` (add `metal` to `Theme`), `src/theme/titanium.ts`
- Create: `src/ui/Metal.tsx`
- Modify: `src/ui/GlossButton.tsx`, `src/ui/CheckBox.tsx`, `src/navigation/GlassTabBar.tsx`, plus any other `Gloss` user that is a primary chrome surface (`grep -rn "<Gloss" src app`)
- Modify: `DESIGN.md` §2 / §6a (describe the brushed chrome, replacing the gloss description)
- Test: `src/theme/titanium.test.ts` (extend)

**Interfaces:**
- Consumes: `grainLines` (Task 1), `useSvgId` (`src/ui/useSvgId`).
- Produces:
  - `Theme['metal']`:
    ```ts
    {
      body: string[]; bodyStops: number[];
      highlight: string; highlightOpacity: number;
      reflection: string; reflectionOpacity: number;
      rimDark: string; rimLight: string;
      grainLight: string; grainDark: string;
      ink: string; inkShadow: string;
    }
    ```
  - `export function Metal({ height }: { height: number }): JSX.Element`. It's an absolute-fill layer with `pointerEvents="none"`. The parent sets `overflow: 'hidden'` and the radius. `height` is the surface's layout height, used to draw grain only when `height >= 32` (spec answer 5).

- [ ] **Step 1: Write the failing token test** (in `titanium.test.ts`)

```ts
test('metal body matches the chosen light brushed chrome', () => {
  expect(titanium.metal.body).toEqual(['#f2f2f4', '#c4c4ca', '#8e8e96', '#9c9ca3', '#c9c9ce', '#e4e4e8', '#8c8c94']);
  expect(titanium.metal.bodyStops).toEqual([0, 0.22, 0.46, 0.58, 0.72, 0.86, 1]);
  expect(titanium.metal.bodyStops).toHaveLength(titanium.metal.body.length);
});
```

- [ ] **Step 2: Run** `npx jest src/theme`. Expected: FAIL.
- [ ] **Step 3: Add the tokens.** Values from the spec, Phase 1:
  - highlight and reflection: white at 0.95
  - `rimDark`: `rgba(0,0,0,0.45)`
  - `rimLight`: `rgba(255,255,255,0.55)`
  - `grainLight`: `#ffffff`
  - `grainDark`: `#000000`
  - `ink`: `#0c0c0e`
  - `inkShadow`: `rgba(255,255,255,0.55)`
- [ ] **Step 4: Implement `Metal`** with react-native-svg. Layers, bottom to top:
  1. the body vertical `LinearGradient`
  2. a top-highlight `RadialGradient` (center 40%/14%, radii about 60%×32%)
  3. a bottom-reflection `RadialGradient` (50%/82%, about 55%×30%)
  4. grain `Line`s (full width, `strokeWidth` 0.5, color `grainLight` or `grainDark` by `light`, the line's `opacity`, seed 4)
  5. the rim: a 1 px inset dark stroke, a 1 px top light line, and a soft bottom shade
- [ ] **Step 5: Swap `Gloss` for `Metal`** in the primary `GlossButton`, the checked `CheckBox` and the active tab pill. Label ink becomes `metal.ink` with a 0/1 `inkShadow` text shadow. `Sheen` stays layered above `Metal`, unchanged. Measure height with `onLayout`, or pass the known fixed height.
- [ ] **Step 6: Update `DESIGN.md`:** describe the material and the rule "grain only on surfaces ≥ 32 px tall". Keep `Gloss.tsx` only if something still uses it; otherwise delete it.
- [ ] **Step 7: Run** `npx jest`, `npx tsc --noEmit`, `npx expo lint`. Expected: all clean.
- [ ] **Step 8: Check by eye** with `npx expo start --web`: Train tab, tab bar and a workout's checkboxes, against `chrome-on-screen.html` (light column).
- [ ] **Step 9: Commit** `feat: light brushed chrome replaces gloss`.

---

## Phase 2: Live workout

### Task 3: `isPrMoment`

**Files:**
- Create: `src/domain/prMoment.ts`
- Test: `src/domain/prMoment.test.ts`

**Interfaces:**
- Produces: `export function isPrMoment(before: Pick<WSet, 'completed' | 'prs'> | null, after: Pick<WSet, 'completed' | 'prs'> | null): boolean` (`WSet` from `src/db/repos/workouts`). True only when `before` was not completed and `after` is completed with `prs.length > 0`.

- [ ] **Step 1: Write the failing tests**

```ts
import { isPrMoment } from './prMoment';
import type { PrKind } from './types';
const s = (completed: boolean, prs: PrKind[] = []) => ({ completed, prs });

test('ticking a set that earns a PR is a moment', () => {
  expect(isPrMoment(s(false), s(true, ['heaviest']))).toBe(true);
});
test('ticking a set with no PR is not', () => {
  expect(isPrMoment(s(false), s(true))).toBe(false);
});
test('a set that was already complete is not (reopen, recompute)', () => {
  expect(isPrMoment(s(true, ['heaviest']), s(true, ['heaviest']))).toBe(false);
  expect(isPrMoment(s(true), s(true, ['heaviest']))).toBe(false);
});
test('unticking is not', () => {
  expect(isPrMoment(s(true, ['heaviest']), s(false))).toBe(false);
});
test('missing snapshots are not', () => {
  expect(isPrMoment(null, s(true, ['heaviest']))).toBe(false);
  expect(isPrMoment(s(false), null)).toBe(false);
});
```

(Replace `'weight'` with a real `PrKind` value from `src/domain/records.ts`.)

- [ ] **Step 2: Run** `npx jest src/domain/prMoment.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: isPrMoment rule`.

### Task 4: Set-row motion and the PR moment

**Files:**
- Modify: `src/components/SetRow.tsx`, `src/components/ExerciseBlock.tsx`, `app/workout.tsx`

**Interfaces:**
- Consumes: `isPrMoment` (Task 3), `Sheen`, `LIQUID_*` and the appear keyframes in `src/exercises/motion.ts`.
- Produces: a new `SetRow` prop, `prMoment?: number`. It's a token: whenever it changes to a value > 0, the row plays the PR moment once. `ExerciseBlock` passes it through per set.

- [ ] **Step 1: Wire the trigger** in `completeSetFlow` (`app/workout.tsx`):
  1. Read the set with `findSet(workout, setId)` before `act()`, and from `useWorkout.getState().workout` after.
  2. If `isPrMoment(before, after)`, store `{ setId, token: n + 1 }` in screen state and fire `Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)` (when `settings.haptics` is on).
  3. Pass the token down to that set's row only.
- [ ] **Step 2: Row motion in `SetRow`:**
  - **Done fade:** the background fades between transparent and `rowDone` over 200 ms. Use an animated opacity on a `rowDone` underlay view so colors stay as tokens.
  - **Appear:** a new row rises in with the existing liquid appear (26 px, 1.5 × 0.5 → 0.94 × 1.08 → 1, 300 ms) via a reanimated `entering`.
  - **Remove:** the row's height collapses before unmount (`exiting`, 300 ms, `LIQUID_EASE`).
  - Rows present on first screen render don't animate in. Skip `entering` on the initial mount of the list.
- [ ] **Step 3: PR moment in `SetRow`** when `prMoment` changes:
  - a `Sheen` sweeps the whole row (`SHEEN_MS`)
  - the `PR` badge rises in with the liquid appear
  - then a second, smaller `Sheen` passes over the badge, starting at 60% of `LIQUID_MS`
  - Without a moment, the badge renders statically as today.
- [ ] **Step 4: Run** `npx jest`, `npx tsc --noEmit`, `npx expo lint`. Expected: clean.
- [ ] **Step 5: Check by eye** on web against `pr-moment.html` variant B. Check four cases: tick a PR set, tick a normal set, untick, and add and remove a set.
- [ ] **Step 6: Commit** `feat: set row motion and PR moment`.

---

## Phase 3: Rest timer

### Task 5: Rest "done, not acknowledged" state

**Files:**
- Modify: `src/domain/restTimer.ts`, `src/workout/restStore.ts`, `app/workout.tsx` (hydrate call, plus tick, finish and discard paths)
- Test: `src/domain/restTimer.test.ts`, `src/workout/restStore.test.ts`

**Interfaces:**
- Produces:
  - In `restTimer.ts`: `export const REST_DONE_TTL_MS = 15 * 60_000;` and `export function keepRestOnHydrate(endsAt: number, now: number, workoutActive: boolean): boolean`. It returns false if `!workoutActive`, true while running, and true when done with `now - endsAt <= REST_DONE_TTL_MS`.
  - In `useRest`:
    - `hydrate(db: Db, now: number, workoutActive: boolean): void`. It uses `keepRestOnHydrate` and clears the row otherwise.
    - `acknowledge(db: Db): void`, which clears the state and the persisted row.
    - **Remove `expire`.** A rest whose `endsAt <= now` simply *is* done. Nothing marks it.
  - `start`, `skip` and `adjust` are unchanged. `start` replaces a done rest.

- [ ] **Step 1: Write the failing domain tests:**
  - `keepRestOnHydrate(1000, 500, true)` is true
  - `keepRestOnHydrate(0, REST_DONE_TTL_MS, true)` is true
  - `keepRestOnHydrate(0, REST_DONE_TTL_MS + 1, true)` is false
  - `keepRestOnHydrate(1000, 500, false)` is false
- [ ] **Step 2: Write the failing store tests:**
  - **Done rest kept on hydrate:** `setActiveRest(db, { endsAt: 10_000, totalSec: 60, nextLabel: 'Bench', notificationId: null }, 0)`, then `hydrate(db, 10_000 + 60_000, true)` keeps `endsAt === 10_000`, and `getActiveRest(db)` is still non-null.
  - **Stale done rest cleared on hydrate:** with the same row, `hydrate(db, 10_000 + REST_DONE_TTL_MS + 1, true)` gives `endsAt === null` and `getActiveRest(db) === null`.
  - **No workout clears it:** `hydrate(db, 5_000, false)` on a running row clears it.
  - **Acknowledge clears and persists:** after `start` and then `acknowledge(db)`, `endsAt === null` and `getActiveRest(db) === null`.
  - **Start replaces a done rest:** a done row, then `start(db, 90, now)`, gives `endsAt === now + 90_000`.
  - Delete the old `expire` test, or rewrite it as an acknowledge test.
- [ ] **Step 3: Run** `npx jest src/domain/restTimer.test.ts src/workout/restStore.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.** In `app/workout.tsx`:
  - pass `workout !== null` to `hydrate`
  - in `toggleSet` and `logDialSet`, call `acknowledge` when the rest is done before any new `start`
  - finish and discard already call `skip`, so keep them
- [ ] **Step 5: Run.** Expected: PASS. Then run the full `npx jest`, `npx tsc --noEmit` and `npx expo lint`.
- [ ] **Step 6: Commit** `feat: rest stays done until acknowledged`.

### Task 6: Rest bar motion and GO

**Files:**
- Modify: `src/dial/RestDial.tsx`, `app/workout.tsx` (`RestBar` props)

**Interfaces:**
- Consumes: `useRest().acknowledge` (Task 5), `Metal` (Task 2), `shouldBuzzOnExpiry`, `Sheen`.
- Produces: in `RestBarProps`, remove `onExpire` and add `onAcknowledge(): void`. `RestBar` renders the GO face whenever `remainingSec <= 0`.

- [ ] **Step 1: GO face.** When `remainingSec <= 0`, the bar shows:
  - `Metal` as its background
  - **GO** in `font.displayHeavy`, about 30 px, `metal.ink`
  - below it, in mono, `SET {ordinal}/{total} · {TITLE}` from `next`
  - The whole bar is a `Pressable` that calls `onAcknowledge`. GO is static: no loop.
- [ ] **Step 2: Live pour versus quiet restore.** The pour plays only when `remainingSec` crosses from > 0 to <= 0 while mounted **and** `shouldBuzzOnExpiry(endsAt, now)` is true:
  1. the chrome reveals from the bottom center (300 ms, `LIQUID_EASE`)
  2. one squash: 1.03 × 0.9 → 0.99 × 1.03 → 1
  3. one `Sheen`
  4. a heavy haptic, which is the existing rule
  - Otherwise GO appears statically, with no haptic.
- [ ] **Step 3: Enter and exit.**
  - **Enter:** the bar rises in with the liquid appear when a rest starts.
  - **Exit (acknowledge, skip, tick):** the bar sinks: translateY +20 px with 0.94 × 1.08 at 45%, then +110 px with 0.86 × 1.2 and opacity 0 at 300 ms.
  - When a tick starts a new rest during GO, the old bar's sink and the new bar's rise run at the same time (spec answer 3). Key the bar by `endsAt` so they are separate elements.
- [ ] **Step 4: Expand and collapse.** The height animates between the collapsed and expanded layouts over `LIQUID_MS` with `LIQUID_EASE`. During the move, the glass thins visually (`scaleY` dips to 0.94). This is a transform only, separate from the height animation (spec answer 6).
- [ ] **Step 5: Needle glide.** Drive the needle angle from a shared value.
  - Each second, `withTiming` it to the new angle over 1000 ms with `Easing.linear`.
  - Render the needle `Line` and `Circle` through `Animated.createAnimatedComponent` and `useAnimatedProps`.
  - A `+15S` or `−15S` adjust snaps with `withTiming` 180 ms, `Easing.out`.
- [ ] **Step 6: Run** `npx jest`, `npx tsc --noEmit`, `npx expo lint`. Expected: clean.
- [ ] **Step 7: Check by eye** against `rest-end.html` variant C. Check five cases: a short rest reaching zero while collapsed, the same while expanded, tapping GO, ticking during GO, and reloading the page during GO (static GO, no pour).
- [ ] **Step 8: Commit** `feat: rest bar motion and chrome GO`.

---

## Phase 4: Charts, History, Settings

### Task 7: Chart grow and draw

**Files:**
- Modify: `src/components/lineChartLayout.ts`, `src/components/LineChart.tsx`, `src/components/BarChart.tsx`, `app/(tabs)/progress.tsx`, `app/progress/[exerciseId].tsx`
- Create: `src/ui/useChartPlay.ts`
- Test: `src/components/lineChartLayout.test.ts` (extend)

**Interfaces:**
- Produces:
  - `export function polylineLength(points: { x: number; y: number }[]): number`, in `lineChartLayout.ts`. Use the point type `layoutLine` already returns.
  - `export function useChartPlay(): number` returns a token that increments when the screen should replay: on tab focus or first open, not on return from a pushed screen. If expo-router can't tell these apart cleanly, increment once per mount.
  - `LineChart` and `BarChart` get the prop `playKey?: number`. A change replays the entrance.

- [ ] **Step 1: Write the failing tests:**
  - `polylineLength([])` is 0
  - `polylineLength([{x:0,y:0}])` is 0
  - `polylineLength([{x:0,y:0},{x:3,y:4}])` is 5
  - `polylineLength([{x:0,y:0},{x:3,y:4},{x:3,y:10}])` is 11
- [ ] **Step 2: Run** `npx jest src/components/lineChartLayout.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `polylineLength`.** Run the tests. Expected: PASS.
- [ ] **Step 4: Animate.**
  - **`BarChart`:** each bar scaleY 0 → 1 from the baseline, 300 ms `LIQUID_EASE`, delay `index * 25` ms.
  - **`LineChart`:**
    - `strokeDasharray = length`, `strokeDashoffset` length → 0 over 300 ms after a 120 ms delay
    - each dot fades in (120 ms) when the line reaches it: delay `120 + (i / n) * 280`
    - the latest point and its glow scale 0 → 1 at a 400 ms delay
  - Use `useAnimatedProps` on SVG elements.
- [ ] **Step 5: Wire** `useChartPlay()` into both screens.
- [ ] **Step 6: Run** the checks. **Check by eye** against `charts.html` variant B. Then: tab switch replays it, Back from exercise detail doesn't, and an exercise with one data point works.
- [ ] **Step 7: Commit** `feat: charts grow and draw`.

### Task 8: History list entrance

**Files:**
- Create: `src/domain/firstTime.ts`
- Modify: `app/(tabs)/history.tsx`
- Test: `src/domain/firstTime.test.ts`

**Interfaces:**
- Produces: `export function createFirstTimeGate(): () => boolean`. The returned function returns true on its first call and false after that. History keeps one gate at module scope, so it's "first focus this app session".

- [ ] **Step 1: Write the failing tests:**
  - the first call is true, the second and third are false
  - two gates are independent
- [ ] **Step 2: Run.** Expected: FAIL. **Implement**, then run. Expected: PASS.
- [ ] **Step 3: Animate.** On History's first focus (gate true), rows with index < 8 rise in with the liquid appear, delay `index * 30` ms. Rows ≥ 8, and every later render, appear plainly.
- [ ] **Step 4: Run** the checks. **Check by eye:** open History (staggered), switch away and back (plain), and scroll down (plain).
- [ ] **Step 5: Commit** `feat: history list entrance`.

### Task 9: Settings chip slide and dial expand

**Files:**
- Create: `src/ui/ChipGroup.tsx`
- Modify: `app/(tabs)/settings.tsx`

**Interfaces:**
- Consumes: `stretchFrame` (`src/domain/liquid.ts`), `Metal`, `Sheen`, `LIQUID_*`.
- Produces: `export function ChipGroup<T extends string | number>({ options, value, onChange, testIDPrefix }: { options: { value: T; label: string }[]; value: T; onChange(v: T): void; testIDPrefix: string }): JSX.Element`. Each chip keeps the testID `${testIDPrefix}-${String(value)}`.
  - **Keep the existing testIDs** (`unit-kg`, `unit-lb`, `plate-${step}`, `haptics-on`, `haptics-off`) by choosing prefixes. The haptics group maps `true`/`false` to `'on'`/`'off'`.

- [ ] **Step 1: Build `ChipGroup`.**
  - Measure each chip with `onLayout`.
  - One absolutely positioned pill renders `Metal` and a `Sheen`.
  - On a value change, animate progress 0 → 1 (`LIQUID_MS`, `LIQUID_EASE`) and derive left, width and scaleY with `stretchFrame(from, to, width, t, fromWidth)`.
    - On interrupt, `from` and `fromWidth` are the pill's current values.
    - On first layout, place the pill without animating.
  - Chip text is `metal.ink` on the pill and `textDim` off it.
- [ ] **Step 2: Replace** the three `FilterChip` groups in Settings with `ChipGroup`.
- [ ] **Step 3: Dial expand.** The default-rest `Dial` opens and closes with an animated height (`LIQUID_MS`, `LIQUID_EASE`) and doesn't mount or unmount abruptly.
- [ ] **Step 4: Run** the checks. **Check by eye:** tap each chip, tap KG → LB → KG fast (it ends on KG with no jump), and open and close the dial.
- [ ] **Step 5: Commit** `feat: settings chip slide and dial expand`.

### Task 10: `DESIGN.md` §5 and the final pass

**Files:**
- Modify: `DESIGN.md` §5

- [ ] **Step 1: Add rows to the §5 table** for each motion built in Tasks 4–9, with their specs: row done fade, set appear and collapse, PR moment, rest appear and sink, rest expand, needle glide, GO pour, chart grow and draw, list stagger, chip slide, dial expand.
- [ ] **Step 2: Add the named exceptions:**
  - GO is a static state that waits for acknowledgement
  - staggers may total about 500 ms while each item moves for 300 ms or less
- [ ] **Step 3: Update the haptics line:** a heavy impact marks a PR and the end of rest.
- [ ] **Step 4: Run** `npx jest`, `npx tsc --noEmit`, `npx expo lint`. Expected: clean.
- [ ] **Step 5: Commit** `docs: motion table for chrome and app-wide motion`.
