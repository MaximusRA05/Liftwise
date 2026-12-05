# Tab bar pill and tab change (design)

**Intent.** Switching tabs shows hard vertical "dividers". The owner wants them gone and the tab
change to feel like the rest of the app: liquid, heavy, quick. Size: a small change.

## What is wrong today (recorded on the owner's phone, 2026-12-06)

1. **Pill seam.** While the tab pill stretches (`stretchFrame`), the `Metal` SVG inside it stays at the
   pill's resting width. The extra width shows the flat `metal.body[2]` fill with a hard vertical edge.
2. **Page seams.** `animation: 'shift'` (150 ms) slides each scene 50 px at partial opacity. Every
   tab screen draws its own `Backdrop`, and the navigator has no theme, so react-navigation's light
   default background (`rgb(242,242,242)`) shows through as a light band. Text from both pages is
   visible at once ("HIS" over "PROGRESS").

## Goals, non-goals, anti-goals

- **Goals:** no seam in the pill at any frame; no seam, band or doubled text between pages; the tab
  change uses the app's motion (`LIQUID_EASE`, `LIQUID_MS`).
- **Non-goals:** changing the pill's stretch shape or the Sheen; transitions of pushed screens
  (`workout`, `history/[id]`, ...).
- **Anti-goals:** a tab change that makes the lifter wait (over 300 ms); the pill's resting look changes
  visibly; motion that bounces or overshoots.

## Approaches (shown side by side in a browser demo; the owner picked A)

- **A. Content glides (picked).** One `Backdrop` behind all tabs stays still. Only the page content
  fades and glides 24 px. Nothing doubles, so there is no edge to see.
- **B. Crossfade.** No seams, but both pages' text is visible mid-fade and it feels flat.
- **C. Full-width slide.** Clear direction, but heavy for quick taps between sets, and page edges show.

## Design

1. **Shared backdrop.** `app/(tabs)/_layout.tsx` wraps `<Tabs>` in `<Backdrop>`. The four tab screens
   (`index`, `history`, `progress`, `settings`) drop their own `Backdrop`. `sceneStyle` becomes
   transparent.
2. **No light container.** The navigation theme's `background` (and `card`) are `color.bg`, so nothing
   light can ever show behind a scene, for tabs or stacks.
3. **Tab change.** Custom `sceneStyleInterpolator` plus `transitionSpec` (timing, `LIQUID_MS`,
   `LIQUID_EASE`) instead of `'shift'`:
   - `translateX`: progress −1, 0, 1 → −24, 0, 24 px.
   - `opacity`: visible only near 0 (for example −1, −0.5, 0, 0.5, 1 → 0, 0, 1, 0, 0), so the
     outgoing page is gone before the incoming one appears and they never overlap.
4. **Pill.** The chrome covers the whole pill at every frame of the stretch. The resting look stays
   the same, including the rim.
5. **Haptic (my call).** `tabHaptic`: a selection tick when the tab changes, nothing when tapping the
   tab that is already open, following the user's haptics setting. This fills the empty
   `TODO(human)` in `GlassTabBar.tsx`.
6. **DESIGN.md §5.** The "Screen change" row describes the new tab change.

## Left to the builder

- How the pill's chrome follows the width: for example, draw `Metal` at the bar's full width inside
  the clipping pill (centred on it) and keep the rim with a border overlay. Check the resting pill
  against today's on the phone.
- Exact opacity breakpoints, as long as the pages never overlap and the change takes ≤ 300 ms.

## Checks

No tests (UI only, project rule). Check by eye on the phone: record a tab switch with
`adb screenrecord` and step through the frames for any seam, band or doubled text. Run
`npx expo lint` and `npx tsc --noEmit`.
