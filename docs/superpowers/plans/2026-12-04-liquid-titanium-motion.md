# Liquid Titanium Motion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the app a signature "molten titanium" motion (stretch, squash, sheen) and replace the blank boot screen with a launch skeleton.

**Architecture:** One pure, tested worklet (`stretchFrame`) computes the pill's stretch. A small UI motion kit (`src/ui/liquid.ts`, `Sheen`, `useSquash`) is reused by the tab bar, buttons, checkboxes and tray chips. `LaunchSkeleton` renders from `app/_layout.tsx` while the DB and fonts load.

**Tech Stack:** Reanimated 4 (shared values, `withTiming`, `useReducedMotion`), react-native-svg (sheen gradient), jest.

**Spec:** `docs/superpowers/specs/2026-12-04-liquid-titanium-motion-design.md`

## Global Constraints

- No bounce or overshoot past the resting shape; no animation over 300 ms (the sheen sweep is 420 ms but is decoration over an already-settled shape).
- Easing `Easing.bezier(0.3, 0.7, 0.2, 1)`, duration 300 ms, for every liquid motion.
- Colors only via `useTheme()`; no hex or `rgba()` outside `src/theme/titanium.ts` (the test enforces this).
- No new dependencies.
- When `useReducedMotion()` is true: no stretch, no squash, no sheen, no skeleton shimmer (plain moves/fades only).
- No screen or component tests (AGENTS.md). Only `src/domain/liquid.ts` gets tests.
- Do not touch the `TODO(human)` in `tabHaptic`.
- No commits unless the owner asks; the commit steps below are skipped until then.

## Review Focus

- Bar width changes (rotation, web resize) mid-animation: pill must land on the focused slot, not a stale one. Recompute targets from `slot` each effect run; set `progress` to 1 when `slot` changes without an index change.
- First layout (`slot` goes 0 → real width): pill must appear in place with no stretch from x=0.
- Rapid tab taps: a new tap mid-stretch starts from the pill's current left/width, not the old slot (store the current left as the new `from`).
- Disabled primary button: no squash, no sheen.
- Web: the skeleton must render before fonts load (no custom `fontFamily` in it), and must not flash for a fast boot (native opens DB synchronously, so it only shows while fonts load).

---

### Task 1: `stretchFrame` worklet

**Files:**
- Create: `src/domain/liquid.ts`
- Test: `src/domain/liquid.test.ts`

**Interfaces:**
- Produces: `export interface StretchFrame { left: number; width: number; scaleY: number }` and `export function stretchFrame(from: number, to: number, width: number, t: number): StretchFrame` (marked `'worklet'`). `from`/`to` are the pill's left x at rest; `t` in 0..1 is already eased by the caller.

- [x] **Step 1: Write the failing tests** (`src/domain/liquid.test.ts`)

```ts
import { stretchFrame } from './liquid';

describe('stretchFrame', () => {
  it('rests at from at t=0 and at to at t=1', () => {
    expect(stretchFrame(0, 100, 80, 0)).toEqual({ left: 0, width: 80, scaleY: 1 });
    const end = stretchFrame(0, 100, 80, 1);
    expect(end.left).toBeCloseTo(100);
    expect(end.width).toBeCloseTo(80);
    expect(end.scaleY).toBeCloseTo(1);
  });
  it('leading edge reaches the target by t=0.45 when moving right', () => {
    const f = stretchFrame(0, 100, 80, 0.45);
    expect(f.left + f.width).toBeCloseTo(180);
    expect(f.left).toBeLessThan(100);
  });
  it('mirrors when moving left: left edge leads', () => {
    const f = stretchFrame(100, 0, 80, 0.45);
    expect(f.left).toBeCloseTo(0);
    expect(f.left + f.width).toBeGreaterThan(80);
  });
  it('thins to 0.78 at the midpoint', () => {
    expect(stretchFrame(0, 100, 80, 0.5).scaleY).toBeCloseTo(0.78);
  });
  it('never gets narrower than the pill', () => {
    for (let t = 0; t <= 1; t += 0.05) expect(stretchFrame(0, 300, 80, t).width).toBeGreaterThanOrEqual(80 - 1e-9);
  });
  it('stays still when from === to', () => {
    expect(stretchFrame(40, 40, 80, 0.5)).toEqual({ left: 40, width: 80, scaleY: 1 });
  });
  it('clamps t outside 0..1', () => {
    expect(stretchFrame(0, 100, 80, -0.2)).toEqual(stretchFrame(0, 100, 80, 0));
    expect(stretchFrame(0, 100, 80, 1.3)).toEqual(stretchFrame(0, 100, 80, 1));
  });
});
```

- [x] **Step 2: Run** `npx jest src/domain/liquid.test.ts`. Expected: FAIL, module not found.

- [x] **Step 3: Implement `stretchFrame`.** Algorithm (not determined by the signature):
  - `t` clamped to 0..1. `lead = min(1, t / 0.45)`, `trail = clamp((t - 0.3) / 0.7, 0, 1)`.
  - `a = from + (to - from) * lead`, `b = from + (to - from) * trail`.
  - Moving right (`to > from`): `left = b`, `width = a - b + width`. Moving left: `left = a`, `width = b - a + width`.
  - `scaleY = from === to ? 1 : 1 - 0.22 * sin(π·t)`.

- [x] **Step 4: Run** `npx jest src/domain/liquid.test.ts`. Expected: PASS (7 tests).

---

### Task 2: Motion kit + liquid tab pill

**Files:**
- Create: `src/ui/liquid.ts`, `src/ui/Sheen.tsx`
- Modify: `src/navigation/GlassTabBar.tsx` (pill animation, lines ~27 and ~42–60)

**Interfaces:**
- Consumes: `stretchFrame` (Task 1).
- Produces:
  - `src/ui/liquid.ts`: `export const LIQUID_EASE = Easing.bezier(0.3, 0.7, 0.2, 1)`, `export const LIQUID_MS = 300`, `export const SHEEN_MS = 420`.
  - `src/ui/Sheen.tsx`: `export function Sheen({ trigger }: { trigger: number })`. Absolute-fill, `pointerEvents="none"`, parent must have `overflow: 'hidden'`. An SVG `LinearGradient` (horizontal, slightly diagonal) with `color.text` at stop opacity 0 → 0.9 (offset 0.5) → 0, covering ~40% of the width. Each time `trigger` changes (skip the first render), translateX runs −120% → 120% of the measured width over `SHEEN_MS` with `Easing.inOut(Easing.cubic)`. Renders nothing when `useReducedMotion()` is true. Never loops.

- [x] **Step 1:** Create `liquid.ts` and `Sheen.tsx` per the interfaces.
- [x] **Step 2:** In `GlassTabBar`, replace the `x` spring (and the now-unused `SPRING`) with: shared values `from`, `to`, `progress`. On `state.index`/`slot` change: if `slot === 0` or first layout or reduced motion, set `from = to = index * slot`, `progress = 1`; else `from` = current rendered left (from the last frame), `to = index * slot`, `progress = 0 → withTiming(1, { duration: LIQUID_MS, easing: LIQUID_EASE })`. `useAnimatedStyle` calls `stretchFrame(from, to, slot, progress)` and returns `{ width, transform: [{ translateX: left }, { scaleY }] }`. Put `<Sheen trigger={state.index} />` inside the pill after `<Gloss />`.
- [x] **Step 3:** `npx tsc --noEmit` and `npx expo lint` (run twice if it regenerates `eslint.config.js`, then delete that file). Expected: clean except the known `Haptics` warning in `GlassTabBar`. If the React Compiler lint flags shared-value writes, move them into a module-level helper (same fix as `makeChipGesture` in `PickTray.tsx`).
- [x] **Step 4:** Browser check: `npx expo start --web`, tap all tabs both ways and rapidly; resize the window. Pill stretches, thins, lands exactly on the tab; sheen sweeps once.

---

### Task 3: Press squash on primary buttons and checkboxes

**Files:**
- Modify: `src/ui/liquid.ts`, `src/ui/GlossButton.tsx`, `src/ui/CheckBox.tsx`

**Interfaces:**
- Produces: `export function useSquash(enabled: boolean): { style: AnimatedStyle; onPressIn: () => void }` in `src/ui/liquid.ts`. `onPressIn` runs a `withSequence` on `scaleX`/`scaleY`: `(1.05, 0.86)` at 35% of `LIQUID_MS`, `(0.98, 1.03)` at 70%, `(1, 1)` at 100%, each `withTiming` with `LIQUID_EASE`. Does nothing when `!enabled` or reduced motion.

- [x] **Step 1:** Add `useSquash`.
- [x] **Step 2:** `GlossButton`: make the root an `Animated.createAnimatedComponent(Pressable)` (module level). For `primary && !disabled`, use `useSquash(true)` and add a `Sheen` whose trigger increments on press-in. Ghost keeps the existing `pressed ? 0.96 : 1` scale and gets neither.
- [x] **Step 3:** `CheckBox`: same squash replacing the 0.92 scale. No sheen (22 px is too small to read it).
- [x] **Step 4:** `tsc`, lint, browser check: Log set / Finish / checkboxes in the live workout and the picker.

---

### Task 4: Liquid tray chips

**Files:**
- Modify: `src/exercises/motion.ts` (`chipIn`)

- [x] **Step 1:** Change `chipIn` to: initial `opacity 0.4`, `translateY 26`, `scaleX 1.5`, `scaleY 0.5`; animate opacity to 1 in 165 ms; `translateY` → −2 → 0, `scaleX` → 0.94 → 1, `scaleY` → 1.08 → 1, via `withSequence` (55% / 45% of `LIQUID_MS`), `LIQUID_EASE`. Import the constants from `src/ui/liquid.ts`. Update the header comment to cite the new DESIGN.md §5.
- [x] **Step 2:** `tsc`, lint, browser check: add 3–4 exercises in the picker.

---

### Task 5: Launch skeleton

**Files:**
- Create: `src/ui/LaunchSkeleton.tsx`
- Modify: `app/_layout.tsx` (both `return null` branches)

**Interfaces:**
- Produces: `export function LaunchSkeleton()`. Must be wrapped by `ThemeProvider` in `_layout` (it uses `useTheme()`).

- [x] **Step 1:** Build `LaunchSkeleton`: full-screen `color.bg`, safe-area padding; a title bone (≈120×34), a label bone, four bones matching the Train screen (≈84, 64, 64 high, `radius.lg`), and a pill-shaped tab-bar bone positioned like `GlassTabBar` (`TAB_BAR_HEIGHT`, bottom `insets.bottom + 12`). Bones use `color.rowDone`. Each bone has a looping sheen (reuse the `Sheen` gradient, but driven by `withRepeat(withTiming(...), -1)` over 1100 ms, staggered 80 ms per bone). No custom `fontFamily`. Reduced motion: static bones.
- [x] **Step 2:** In `_layout.tsx` replace `if (!opened) return null;` and `if (!loaded && !error) return null;` with the skeleton inside `<ThemeProvider theme={titanium}>`. When the app is ready, the root content fades in with `FadeIn.duration(200)`.
- [x] **Step 3:** `tsc`, lint, browser check: hard reload; skeleton shows, shine flows, then the Train screen fades in.

---

### Task 6: DESIGN.md and final verification

**Files:**
- Modify: `DESIGN.md` §5, §8, §9

- [x] **Step 1:** §5: intro becomes "liquid but heavy, like molten titanium: shapes stretch and thin while they move and pull back together; nothing bounces or overshoots". Table rows: *Moving indicator* → stretch (`stretchFrame`, 300 ms, `LIQUID_EASE`), *Press* → squash 1.05/0.86 → 0.98/1.03 → 1 (primary buttons, checkboxes; ghost stays 0.96), *Appear (tray chip)* → rise + squash 300 ms, new *Sheen* row (420 ms, once per move/press, primary chrome only). Rules: "Nothing loops except the REC dot and the launch-skeleton shine"; "Respect reduced motion: no stretch, squash or sheen". §8: keep "bouncy or overshooting springs". §9: remove the launch-animation question (resolved by the skeleton). §6: add `Sheen`, `LaunchSkeleton`.
- [x] **Step 2:** `npx jest` (all pass, +7), `npx tsc --noEmit`, `npx expo lint`.
- [x] **Step 3:** Full browser pass: tabs, live workout, picker, reload.
