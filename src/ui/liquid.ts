import { Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';

// Liquid-titanium motion vocabulary (DESIGN.md §5): heavy, stretches and thins, never bounces.

export const LIQUID_EASE = Easing.bezier(0.3, 0.7, 0.2, 1);
export const LIQUID_MS = 300;
/** One light sweep across chrome. Decoration over an already-settled shape. */
export const SHEEN_MS = 420;

interface Squash {
  sx: SharedValue<number>;
  sy: SharedValue<number>;
}

// Module-level so the React Compiler lint sees no shared-value writes inside the component.
function runSquash({ sx, sy }: Squash): void {
  const step = (v: number, share: number) => withTiming(v, { duration: LIQUID_MS * share, easing: LIQUID_EASE });
  sx.value = withSequence(step(1.05, 0.35), step(0.98, 0.35), step(1, 0.3));
  sy.value = withSequence(step(0.86, 0.35), step(1.03, 0.35), step(1, 0.3));
}

/** Press squash: wider and flatter under the finger, a small counter-stretch, then rest. */
export function useSquash(enabled: boolean) {
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: sx.value }, { scaleY: sy.value }] }));
  const onPressIn = () => {
    if (enabled) runSquash({ sx, sy });
  };
  return { style, onPressIn };
}
