import { Easing, withDelay, withSequence, withTiming, type LayoutAnimation } from 'react-native-reanimated';
import { LIQUID_EASE, LIQUID_MS } from '../ui/liquid';

// Picker entry animations (DESIGN.md §5): quick and heavy, no overshoot.

const OUT = Easing.out(Easing.cubic);

/** Badge pop: scale 0.7 → 1 in 160 ms. */
export function popIn(): LayoutAnimation {
  'worklet';
  return {
    initialValues: { transform: [{ scale: 0.7 }] },
    animations: { transform: [{ scale: withTiming(1, { duration: 160, easing: OUT }) }] },
  };
}

/** Muscle view: slides in 16 px from the right while fading in, 250 ms. */
export function viewIn(): LayoutAnimation {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ translateX: 16 }] },
    animations: {
      opacity: withTiming(1, { duration: 250, easing: OUT }),
      transform: [{ translateX: withTiming(0, { duration: 250, easing: OUT }) }],
    },
  };
}

/**
 * Tray chip (liquid, DESIGN.md §5): rises 26 px squashed flat (1.5 × 0.5), passes a slight
 * counter-stretch (0.94 × 1.08, 2 px high) and settles, 300 ms. No overshoot past rest size.
 */
export function chipIn(): LayoutAnimation {
  'worklet';
  const step = (v: number, share: number) => withTiming(v, { duration: LIQUID_MS * share, easing: LIQUID_EASE });
  const through = (mid: number, end: number) => withSequence(step(mid, 0.55), step(end, 0.45));
  return {
    initialValues: { opacity: 0.4, transform: [{ translateY: 26 }, { scaleX: 1.5 }, { scaleY: 0.5 }] },
    animations: {
      opacity: withTiming(1, { duration: LIQUID_MS * 0.55, easing: LIQUID_EASE }),
      transform: [{ translateY: through(-2, 0) }, { scaleX: through(0.94, 1) }, { scaleY: through(1.08, 1) }],
    },
  };
}

/** Set row removal: the height collapses (and the row fades) before unmount, 300 ms. */
export function rowOut(values: { currentHeight: number }): LayoutAnimation {
  'worklet';
  return {
    initialValues: { height: values.currentHeight, opacity: 1 },
    animations: {
      height: withTiming(0, { duration: LIQUID_MS, easing: LIQUID_EASE }),
      opacity: withTiming(0, { duration: LIQUID_MS, easing: LIQUID_EASE }),
    },
  };
}

/** History card entrance: rises 14 px while fading in, 300 ms liquid ease, staggered by the caller. */
export function cardIn(index: number) {
  return () => {
    'worklet';
    const timing = (v: number) => withDelay(index * 30, withTiming(v, { duration: LIQUID_MS, easing: LIQUID_EASE }));
    return {
      initialValues: { opacity: 0, transform: [{ translateY: 14 }] },
      animations: { opacity: timing(1), transform: [{ translateY: timing(0) }] },
    } satisfies LayoutAnimation;
  };
}
