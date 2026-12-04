import { useEffect, useRef, useState } from 'react';
import { useNavigation } from 'expo-router';
import {
  cancelAnimation,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { LIQUID_EASE, LIQUID_MS } from './liquid';

/**
 * A token that increments when a chart screen should replay its entrance: on first open and when the
 * screen regains focus after a switch to another tab. Returning from a pushed screen (the parent
 * navigator lost focus while this screen blurred) does not replay.
 */
export function useChartPlay(): number {
  const navigation = useNavigation();
  const [token, setToken] = useState(1);
  const skipNext = useRef(false);

  useEffect(() => {
    const offBlur = navigation.addListener('blur', () => {
      const parent = navigation.getParent();
      skipNext.current = parent ? !parent.isFocused() : false;
    });
    const offFocus = navigation.addListener('focus', () => {
      if (skipNext.current) {
        skipNext.current = false;
        return;
      }
      setToken((t) => t + 1);
    });
    return () => {
      offBlur();
      offFocus();
    };
  }, [navigation]);

  return token;
}

function runEntrance(p: SharedValue<number>, delay: number, ms: number): void {
  cancelAnimation(p);
  p.value = 0;
  p.value = withDelay(delay, withTiming(1, { duration: ms, easing: LIQUID_EASE }));
}

/** Progress 0 to 1 that replays whenever playKey changes. */
export function useEntrance(playKey: number | undefined, delay: number, ms: number = LIQUID_MS): SharedValue<number> {
  const p = useSharedValue(0);
  useEffect(() => {
    runEntrance(p, delay, ms);
  }, [playKey, delay, ms, p]);
  return p;
}
