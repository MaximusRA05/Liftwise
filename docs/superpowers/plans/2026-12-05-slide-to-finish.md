# Slide to Finish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the workout header's Finish button with a brushed-chrome slide-to-finish pill.
The slide finishes the workout with no confirm.

**Architecture:**
- Pure rules (threshold, label) live in `src/domain/slideFinish.ts`, with jest tests.
- `src/ui/SlideToFinish.tsx` draws the pill. It uses a gesture-handler `Gesture.Pan` and Reanimated shared values.
- `app/workout.tsx` renders it in the header and calls `doFinish` directly when the slide completes.

**Tech Stack:** Expo SDK 58, react-native-gesture-handler 3.3, Reanimated 4.7, react-native-worklets (`scheduleOnRN`), expo-haptics, jest.

**Spec:** `docs/superpowers/specs/2026-12-05-slide-to-finish-design.md`

## Global Constraints

- Hex values live only in `src/theme/titanium.ts`. Colors and fonts come from `useTheme()`.
- Do not use signal red here.
- No new dependencies.
- Tests cover logic only. Do not write a render test for the component.
- Motion uses `LIQUID_EASE` and `LIQUID_MS` from `src/ui/liquid.ts`, with no bounce.
- Haptics fire only when `settings.haptics` is true.
- Run `npx tsc --noEmit`, `npx jest` and `npx expo lint` before declaring done.

## Review Focus

1. **A double fire on completion** (the finger keeps moving after 90%, or a second `onEnd` arrives).
   `onComplete` must run exactly once. Guard it with a `done` shared value.
2. **The track width is unknown on first render.** `max` comes from `onLayout`. Until then a drag
   must not complete (`max <= 0` → never complete). Covered by the `isSlideComplete` test with `max = 0`.
3. **A vertical scroll that starts on the pill.** The ScrollView must still scroll. Use
   `activeOffsetX([-8, 8])` and `failOffsetY([-12, 12])`.
4. **The unlogged count changes mid-drag** (the rest timer re-renders the screen every second).
   The label re-renders without resetting the knob position.
5. **Screen readers.** `accessibilityActions=[{ name: 'activate', label: 'Finish workout' }]` calls `onComplete`.

---

### Task 1: Domain rules

**Files:**
- Create: `src/domain/slideFinish.ts`
- Test: `src/domain/slideFinish.test.ts`

**Interfaces:**
- Produces:
  - `SLIDE_COMPLETE_AT = 0.9`
  - `isSlideComplete(x: number, max: number): boolean`
  - `slideFinishLabel(unlogged: number): string`

- [x] **Step 1: Write the failing tests.**

```ts
import { isSlideComplete, slideFinishLabel, SLIDE_COMPLETE_AT } from './slideFinish';

test('completes at 90% of travel and beyond', () => {
  expect(SLIDE_COMPLETE_AT).toBe(0.9);
  expect(isSlideComplete(90, 100)).toBe(true);
  expect(isSlideComplete(120, 100)).toBe(true);
  expect(isSlideComplete(89.9, 100)).toBe(false);
});
test('never completes before the track is measured', () => {
  expect(isSlideComplete(0, 0)).toBe(false);
  expect(isSlideComplete(50, 0)).toBe(false);
});
test('label says what drops', () => {
  expect(slideFinishLabel(0)).toBe('FINISH ›››');
  expect(slideFinishLabel(1)).toBe('FINISH · 1 DROP');
  expect(slideFinishLabel(3)).toBe('FINISH · 3 DROP');
});
```

- [x] **Step 2: Run the tests.** Run `npx jest src/domain/slideFinish`. They should FAIL with "Cannot find module".
- [x] **Step 3: Implement.** Mark `isSlideComplete` `'worklet'` so the gesture can call it on the UI thread.
- [x] **Step 4: Run the tests again.** Run `npx jest src/domain/slideFinish`. They should PASS.
- [x] **Step 5: Commit.** `feat: slide-to-finish rules`

### Task 2: SlideToFinish component in the workout header

**Files:**
- Create: `src/ui/SlideToFinish.tsx`
- Modify: `app/workout.tsx`:
  - the header `GlossButton label="Finish"`;
  - the `finish()` confirm.
- Modify: `DESIGN.md`, adding a row to the motion table.

**Interfaces:**
- Consumes: from Task 1, `isSlideComplete` and `slideFinishLabel`. Also `Metal`, `LIQUID_EASE` and `LIQUID_MS`.
- Produces:

  ```ts
  SlideToFinish({
    unlogged: number,
    haptics: boolean,
    onComplete: () => void,
    testID?: string,
  })
  ```

- [x] **Step 1: Build the component.**
  - **Track:** 132 × 36, fully rounded, `overflow: 'hidden'`. Use a dim glass fill and a hairline border from theme colors.
  - **Knob:** 30 × 30 at an inset of 3, with `<Metal height={30} />` and a `›` glyph in `color.metalText` (or the existing on-metal text role).
  - **Travel:** `max = trackWidth - 30 - 6`, taken from `onLayout`.
  - **Label:** `slideFinishLabel(unlogged)`, mono, 9 px, dim, centered with `paddingLeft: 26`. Its opacity is `1 - x / max * 1.2`, clamped at 0.
  - **Gesture:** `Gesture.Pan().activeOffsetX([-8, 8]).failOffsetY([-12, 12])`.
    - `onBegin` → a light haptic through `scheduleOnRN` when `haptics` is on.
    - `onUpdate` → `x = clamp(translationX, 0, max)`.
    - `onEnd`:
      - If `isSlideComplete(x, max)` and not `done`: set `done = true` and `x = max`, pour the chrome fill to full width over `LIQUID_MS`, switch the label to `DONE`, then fire a success notification haptic and call `onComplete`, both through `scheduleOnRN`.
      - Otherwise: `x = withTiming(0, { duration: LIQUID_MS, easing: LIQUID_EASE })`.
  - **Chrome fill:** an absolutely positioned view holding a `<Metal height={36} />`. Its width follows `x + 18` while dragging, and it reaches 100% on completion.
  - **Accessibility:** `accessibilityRole="button"`, `accessibilityLabel` set to the label, and `accessibilityActions` plus `onAccessibilityAction` → `onComplete`.
- [x] **Step 2: Wire it into `app/workout.tsx`.**
  - Replace the header Finish `GlossButton` with:

    ```tsx
    <SlideToFinish unlogged={unlogged} haptics={settings.haptics} onComplete={doFinish} testID="workout-finish" />
    ```

  - Compute `unlogged` once in the render body.
  - Delete `finish()`. The slide replaces its confirm.
- [x] **Step 3: Update DESIGN.md.** Add a motion table row: "Slide to finish | drag; <90% springs back 300 ms liquid ease; ≥90% chrome pours across the track, label DONE | light on grab, success on finish".
- [x] **Step 4: Verify.** `npx tsc --noEmit` should be clean. `npx jest` should be all green. `npx expo lint` should report no errors.
- [x] **Step 5: Check by eye in the browser** (`npx expo start --web`, `/workout`). Check that:
  - an early release springs back;
  - a full slide opens the "Workout done" menu;
  - the label shows `N DROP` when sets aren't logged;
  - the list still scrolls when you start a scroll on the pill.
- [x] **Step 6: Commit.** `feat: slide to finish in the workout header`
