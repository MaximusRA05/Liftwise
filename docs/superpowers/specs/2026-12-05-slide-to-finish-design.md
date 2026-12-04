# Slide to finish (short design)

**Intent.** Finishing a workout should never happen by accident. On the live workout screen
(`app/workout.tsx`), the header Finish button becomes a brushed-chrome slider. The deliberate
drag replaces the "Finish workout?" confirm.

## Approaches

Option A was picked from a live mockup (`.superpowers/brainstorm/9016-1796422028/content/slide-finish.html`).

- **A · Header pill (picked).** A small slider in the Finish button's spot. It is always in reach.
  The knob travels only about 100 px, so the 90% threshold and the spring-back guard against slips.
- B · End of the list: a big slider after the last exercise. Not picked.
- C · Pinned dock: a slider fixed at the bottom of the screen. It covers part of the list for the
  whole workout, and the rest bar would stack on top of it. Not picked.

## Design

- **Look.**
  - The track is a dark glass pill, 132 × 36, in the header where Finish sat.
  - The knob is a 30 px circle with a `Metal` surface (DESIGN.md §6a) and a `›` glyph.
  - The track label is mono and dim:
    - `FINISH ›››` when every set is logged.
    - `FINISH · N DROP` when N sets are not logged.
  - The label fades out as the knob advances.
- **Drag.**
  - It uses react-native-gesture-handler's `Gesture.Pan`, the same as `RestDial`.
  - Releasing below 90% of travel springs the knob back with `LIQUID_EASE`.
  - Reaching 90% completes the slide:
    - chrome pours across the whole track (`LIQUID_MS`);
    - the label reads `DONE`;
    - then `doFinish` runs and the existing "Workout done" menu opens.
- **Haptics.** Both follow `settings.haptics`.
  - A light impact when the knob is grabbed.
  - A success notification when the slide completes.
- **Confirm.** There is no confirm after the slide, so `finish()` loses its confirm menu. Discard and
  Remove exercise keep their `ActionMenu` confirms.
- **Accessibility.** The slider exposes an accessibility action labelled "Finish workout". It
  finishes directly, because a screen reader cannot drag.
- **Logic.** The pure rules go in `src/domain/slideFinish.ts`, with jest tests:
  - the completion threshold;
  - the label for a given unlogged-set count.

  The component itself gets no render test (project rule).
- **Docs.** Add a row for the slider to the motion table in DESIGN.md.

## Left to the builder

The knob's spring, the exact fade curve, and whether the knob hides once the slide is done.
