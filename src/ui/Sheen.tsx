import React, { useEffect, useRef } from 'react';
import { StyleSheet, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { SHEEN_MS } from './liquid';
import { useSvgId } from './useSvgId';

const OFF = 1.2; // fraction of the width the band starts and ends outside the view
const SWEEP = Easing.inOut(Easing.cubic);

export interface SheenProps {
  /** Each change sweeps the light across once (the first render does not). */
  trigger?: number;
  /** Launch skeleton only: sweep forever, `period` ms per pass, starting after `delay` ms. */
  loop?: { delay: number; period: number };
  /** Also sweep once on the first render (a badge that mounts as its moment starts). */
  playOnMount?: boolean;
  /** ms to wait before each triggered sweep (a sweep over a badge that is still rising in). */
  delay?: number;
  /** Peak opacity of the band. */
  strength?: number;
}

function sweepOnce(x: SharedValue<number>, delay = 0): void {
  x.value = -OFF;
  x.value = withDelay(delay, withTiming(OFF, { duration: SHEEN_MS, easing: SWEEP }));
}

function sweepForever(x: SharedValue<number>, delay: number, period: number): void {
  x.value = withDelay(
    delay,
    withRepeat(withSequence(withTiming(-OFF, { duration: 0 }), withTiming(OFF, { duration: period, easing: SWEEP })), -1),
  );
}

/**
 * Light running over chrome (DESIGN.md §5): a diagonal highlight band. Absolute fill; the parent
 * needs `overflow: 'hidden'`.
 */
export function Sheen({ trigger = 0, loop, playOnMount = false, delay: sweepDelay = 0, strength = 0.9 }: SheenProps) {
  const { color } = useTheme();
  const id = useSvgId('sheen');
  const x = useSharedValue(-OFF);
  const w = useSharedValue(0);
  const first = useRef(true);
  const looping = loop !== undefined;

  useEffect(() => {
    if (first.current) {
      first.current = false;
      if (!playOnMount) return;
    }
    if (!looping) sweepOnce(x, sweepDelay);
  }, [trigger, looping, x, sweepDelay, playOnMount]);

  const delay = loop?.delay;
  const period = loop?.period;
  useEffect(() => {
    if (delay !== undefined && period !== undefined) sweepForever(x, delay, period);
  }, [delay, period, x]);

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * w.value }] }));
  const onLayout = (e: LayoutChangeEvent) => {
    w.value = e.nativeEvent.layout.width;
  };

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]} onLayout={onLayout}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0.3">
            <Stop offset={0.3} stopColor={color.text} stopOpacity={0} />
            <Stop offset={0.5} stopColor={color.text} stopOpacity={strength} />
            <Stop offset={0.7} stopColor={color.text} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}
