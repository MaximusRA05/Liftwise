# Tab bar pill and tab change Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the seams from the tab pill and the tab change, and make the tab change a 300 ms liquid content glide over one still backdrop.

**Architecture:** The tabs layout draws one `Backdrop` behind `<Tabs>`; tab scenes go transparent and animate with a custom `sceneStyleInterpolator`. The root stack gets a dark navigation theme, so no light container can show. The pill's chrome stops depending on a per-frame SVG resize.

**Tech Stack:** Expo SDK 58, Expo Router (vendored react-navigation bottom tabs), react-native-reanimated 4, react-native-svg, expo-haptics.

**Spec:** `docs/superpowers/specs/2026-12-06-tab-transition-design.md`

## Global Constraints

- Colors and fonts only from `useTheme()`; hex values only in `src/theme/titanium.ts`.
- Motion: `LIQUID_MS` = 300, curve bezier(0.3, 0.7, 0.2, 1); no bounce or overshoot; nothing over 300 ms.
- No screen or component tests (project rule). Check by eye on the phone.
- Haptic calls follow `getSettings(db).haptics` and end with `.catch(() => undefined)`.
- Never edit `android/` or `ios/` by hand.

## Review Focus

- Tapping a second tab while a change is still running: no frozen half-faded page, the last tab wins.
- Pushed screens (`history/[id]`, `progress/[exerciseId]`, `workout`, `routine/[id]`) still draw their own `Backdrop` and look unchanged.
- Back from a pushed screen to a tab: no light flash and no glide replay.
- Web (`npx expo start --web`): tabs still switch and the backdrop fills the window.
- The resting pill looks the same as before (highlight, grain, rim), on every tab.

---

### Task 1: One backdrop and the content glide

**Files:**
- Create: `src/navigation/tabTransition.ts`
- Modify: `app/(tabs)/_layout.tsx`, `app/(tabs)/index.tsx`, `app/(tabs)/history.tsx`, `app/(tabs)/progress.tsx`, `app/(tabs)/settings.tsx`, `app/_layout.tsx`, `DESIGN.md` (§5 "Screen change" row)

**Interfaces:**
- Produces: `tabSceneInterpolator: BottomTabSceneStyleInterpolator` and `tabTransitionSpec: TransitionSpec` from `src/navigation/tabTransition.ts` (types from Expo Router's bottom-tabs; if they are not exported, type the function by its parameters).

- [ ] **Step 1: Create `src/navigation/tabTransition.ts`**
  - `tabTransitionSpec = { animation: 'timing', config: { duration: LIQUID_MS, easing: Easing.bezier(0.3, 0.7, 0.2, 1) } }`. Use `Easing` from `react-native` (the Animated API), not Reanimated's `LIQUID_EASE`.
  - `tabSceneInterpolator({ current })` returns `sceneStyle` with
    `opacity: progress [-1, -0.5, 0, 0.5, 1] → [0, 0, 1, 0, 0]` and
    `translateX: progress [-1, 0, 1] → [-24, 0, 24]`.

- [ ] **Step 2: Tabs layout.** In `app/(tabs)/_layout.tsx`, wrap `<Tabs>` in `<Backdrop>`. Replace `animation: 'shift'` with `sceneStyleInterpolator: tabSceneInterpolator, transitionSpec: tabTransitionSpec`. Set `sceneStyle: { backgroundColor: 'transparent' }`.

- [ ] **Step 3: Tab screens.** In the four tab screens, replace the root `<Backdrop>` with a plain `<View style={{ flex: 1 }}>` (or drop the wrapper when the child already fills the screen) and remove the unused import. Leave every other `Backdrop` user alone.

- [ ] **Step 4: Dark navigation theme.** In `app/_layout.tsx`, wrap the root navigator in Expo Router's `ThemeProvider` (import it as `NavThemeProvider` to avoid the clash with ours). Pass `DarkTheme` with `colors.background` and `colors.card` set to `color.bg` from `useTheme()`. The theme must sit inside our `ThemeProvider`.

- [ ] **Step 5: DESIGN.md.** Change the §5 "Screen change" row to: tabs share one still `Backdrop`; the content fades and glides 24 px, `LIQUID_MS` on the liquid curve; the outgoing page is gone before the incoming one shows; `fullScreenModal` for the live workout.

- [ ] **Step 6: Check.** Run `npx tsc --noEmit` and `npx expo lint`. Expected: no errors.

- [ ] **Step 7: Commit** `feat(nav): shared tab backdrop and liquid content glide`

### Task 2: Chrome pill that stretches whole, plus the tab haptic

**Files:**
- Modify: `src/navigation/GlassTabBar.tsx`

**Interfaces:**
- Consumes: `Metal` (`src/ui/Metal.tsx`), `stretchFrame` (unchanged).

- [ ] **Step 1: Pill chrome.** Inside the animated pill, draw `Metal` in a child view whose width does not animate: absolute, width = the row's measured width (`barWidth`), centred on the pill with an animated `translateX = (pillWidth - barWidth) / 2` from the same `stretchFrame` result. The pill keeps `overflow: 'hidden'` and its radius, so it only shows the window. Keep the rim with an absolute-fill overlay view on the pill: `borderRadius: radius.pill`, `borderWidth: 1`, `borderColor: metal.rimDark`. Keep `<Sheen>` as is.

- [ ] **Step 2: Haptic.** Implement `tabHaptic(alreadyFocused, enabled)`: return when `alreadyFocused` or `!enabled`; otherwise `Haptics.selectionAsync().catch(() => undefined)`. Delete the `TODO(human)` line.

- [ ] **Step 3: Check.** Run `npx tsc --noEmit` and `npx expo lint`. Expected: no errors.

- [ ] **Step 4: Commit** `fix(nav): tab pill chrome covers the stretch; selection haptic on tab change`

### Task 3: Check on the phone and ship

- [ ] **Step 1:** With Metro running and `adb reverse tcp:8081 tcp:8081`, reload the app. Record `adb shell screenrecord --time-limit 6 /sdcard/lw_nav.mp4` while tapping Train → History → Progress → Settings → Train, then once again with two quick taps. Pull it and step through the frames.
  Expected: no grey block in the pill, no light band, no frame with text from two pages, the resting pill unchanged, and a tick on each tab change.
- [ ] **Step 2:** Open History → a workout → Back, and Progress → an exercise → Back. Expected: no light flash, and pushed screens look as before.
- [ ] **Step 3:** `npx jest` (existing tests stay green), `npx tsc --noEmit`, `npx expo lint`.
- [ ] **Step 4:** Merge the branch into `main`, push `main`, and delete the branch (`git branch -d`).
