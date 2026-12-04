import { Easing, withTiming, type LayoutAnimation } from 'react-native-reanimated';

// Picker entry animations (spec motion table, DESIGN.md §5): quick, damped, no overshoot.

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

/** Tray chip: rises 8 px and grows from 0.9 while fading in, 220 ms. */
export function chipIn(): LayoutAnimation {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ translateY: 8 }, { scale: 0.9 }] },
    animations: {
      opacity: withTiming(1, { duration: 220, easing: OUT }),
      transform: [
        { translateY: withTiming(0, { duration: 220, easing: OUT }) },
        { scale: withTiming(1, { duration: 220, easing: OUT }) },
      ],
    },
  };
}
