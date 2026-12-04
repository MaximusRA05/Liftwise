# Liquid titanium motion + launch skeleton

**Status:** design, awaiting approval · **Date:** 2026-12-04

## Why

The owner finds the current motion "so usual" and wants something special. Motion should be a signature of the app, not just correct. Chosen from a live demo (`.superpowers/brainstorm/.../liquid-motion.html`, variant A).

## Goals

- Motion reads as **heavy molten titanium**: shapes stretch and thin while they move, then pull back together, with no overshoot.
- Light **runs over the chrome** when a chrome surface moves or is pressed.
- A **launch skeleton** replaces the blank screen during boot.

## Non-goals / anti-goals

- No bounce, wobble or overshoot past the resting shape (still banned).
- No new native libraries (Skia was option B, rejected).
- Nothing over 300 ms; nothing that delays logging between sets.
- No skeletons inside screens: data reads are synchronous, so screens render filled on frame one.

## Approaches considered

- **A. Liquid titanium (picked):** Reanimated stretch/squash + an SVG sheen sweep. Fits the Titanium look, no new deps.
- B. Gooey metaballs: true blob merging, needs `@shopify/react-native-skia`, heavier on web, less "metal".
- C. Shine only: lowest risk, but movement stays ordinary, which is the complaint.

## Design

1. **`src/ui/liquid.ts`** (new): the shared motion vocabulary.
   - `LIQUID_EASE` = `Easing.bezier(0.3, 0.7, 0.2, 1)`, `LIQUID_MS` = 300.
   - Pure helper in `src/domain/liquid.ts`: `stretchFrame(from, to, t)` → `{ left, width, scaleY }` for the leading-edge-first stretch (leading edge reaches the target by t≈0.45, trailing edge catches up, `scaleY` dips to 0.78 at the midpoint). Unit-tested.
2. **`Sheen`** (`src/ui/Sheen.tsx`, new): an absolutely positioned SVG diagonal highlight (white 0 → 0.9 → 0, colors from `useTheme()`), translated −120% → 120% over 420 ms. Exposes a `progress` shared value or a `trigger` prop; never loops.
3. **Tab pill** (`GlassTabBar`): replace the `translateX` spring with the stretch: animate one `progress` 0→1 with `withTiming(LIQUID_MS, LIQUID_EASE)` and derive left/width/scaleY via `stretchFrame` in a worklet. Sheen sweeps across the pill on each change.
4. **Press squash** (`GlossButton` primary, `CheckBox`): on press-in, `scaleX 1.05 / scaleY 0.86`, then `0.98 / 1.03`, then rest, over 300 ms. Sheen sweeps across the primary button. Ghost buttons keep the plain 0.96 scale.
5. **Tray chips** (`src/exercises/motion.ts` `chipIn`): rise from 26 px below, squashed `scale(1.5, 0.5)`, through `(0.94, 1.08)` to rest, 300 ms.
6. **Launch skeleton** (`src/ui/LaunchSkeleton.tsx`, new): rendered in `app/_layout.tsx` instead of `return null` while the DB/fonts load. Titanium background, dim title bar, four bones (Train screen shapes), and a tab-bar bone. A liquid-metal sheen flows across the bones, staggered 80 ms. It uses no custom fonts, so it can show before fonts load. Fades out in 200 ms.
7. **`DESIGN.md` §5** rewritten: "liquid but heavy: stretch and thin, never bounce", the table updated with the new specs, and the launch-skeleton shimmer added as the one named exception to "nothing loops". §8 keeps the ban on bounce. §9 "splash or launch animation" is resolved.

## Left to the builder

- Exact bone sizes, matched by eye to the Train screen.
- Reduced motion: owner decided (2026-12-04) the app ignores the OS setting; motion always plays (`ReducedMotionConfig` `ReduceMotion.Never`).

## Checks

- `npx jest` (new `stretchFrame` tests), `npx tsc --noEmit`, `npx expo lint`.
- Check by eye in the browser: tabs, Log set, picker tray, and reload to see the skeleton.
