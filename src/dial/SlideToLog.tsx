import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { isSlideComplete } from '../domain/slideFinish';
import { useTheme } from '../theme/ThemeProvider';
import { LIQUID_EASE, LIQUID_MS } from '../ui/liquid';
import { Metal } from '../ui/Metal';

const TRACK_H = 52;
const KNOB_W = 84;
const KNOB_H = 44;
const INSET = 4;
const COMPLETE_AT = 0.85;

interface Slide {
  x: SharedValue<number>;
  start: SharedValue<number>;
  max: SharedValue<number>;
  busy: SharedValue<boolean>;
}

// Module-level so the React Compiler lint sees no shared-value writes inside the component.
function buildPan(s: Slide, fire: () => void) {
  return Gesture.Pan()
    .activeOffsetX([-8, 8])
    .failOffsetY([-14, 14])
    .onStart(() => {
      'worklet';
      if (s.busy.value) return;
      s.start.value = s.x.value;
    })
    .onUpdate((e) => {
      'worklet';
      if (s.busy.value) return;
      s.x.value = Math.min(s.max.value, Math.max(0, s.start.value + e.translationX));
    })
    .onEnd(() => {
      'worklet';
      if (s.busy.value) return;
      if (isSlideComplete(s.x.value, s.max.value, COMPLETE_AT)) {
        s.busy.value = true;
        s.x.value = withTiming(s.max.value, { duration: LIQUID_MS, easing: LIQUID_EASE }, () => {
          scheduleOnRN(fire);
          s.x.value = withTiming(0, { duration: LIQUID_MS, easing: LIQUID_EASE }, () => {
            s.busy.value = false;
          });
        });
      } else {
        s.x.value = withTiming(0, { duration: LIQUID_MS, easing: LIQUID_EASE });
      }
    });
}

function measure(s: Slide, width: number): void {
  s.max.value = Math.max(0, width - KNOB_W - INSET * 2);
}

/** Slide-to-log pill. Drag the knob past 85% to log; earlier it springs back. Screen readers get a plain activate action. */
export function SlideToLog({ haptics, onLog, testID }: { haptics: boolean; onLog: () => void; testID?: string }) {
  const { color, font, radius } = useTheme();
  const x = useSharedValue(0);
  const start = useSharedValue(0);
  const max = useSharedValue(0);
  const busy = useSharedValue(false);

  // The gesture only bumps a counter (setters are stable); the effect reads the latest props.
  const [fired, setFired] = useState(0);
  const fire = useCallback(() => setFired((n) => n + 1), []);
  const latest = useRef({ haptics, onLog });
  useEffect(() => {
    latest.current = { haptics, onLog };
  });
  useEffect(() => {
    if (fired === 0) return;
    if (latest.current.haptics) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    latest.current.onLog();
  }, [fired]);
  const pan = useMemo(() => buildPan({ x, start, max, busy }, fire), [x, start, max, busy, fire]);

  const knobStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const labelStyle = useAnimatedStyle(() => ({
    opacity: max.value > 0 ? Math.max(0, 1 - (x.value / max.value) * 1.4) : 1,
  }));

  return (
    <GestureDetector gesture={pan}>
      <View
        testID={testID}
        onLayout={(e: LayoutChangeEvent) => measure({ x, start, max, busy }, e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="button"
        accessibilityLabel="Log set"
        accessibilityHint="Slide right to log the set"
        accessibilityActions={[{ name: 'activate', label: 'Log set' }]}
        onAccessibilityTap={fire}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'activate') fire();
        }}
        style={[styles.track, { backgroundColor: color.glassFill, borderColor: color.glassBorder, borderRadius: radius.pill }]}
      >
        <Animated.View pointerEvents="none" style={[styles.labelWrap, labelStyle]}>
          <Text style={{ fontFamily: font.mono, fontSize: 11, letterSpacing: 1.2, color: color.textDim }}>SLIDE TO LOG SET</Text>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.knob, knobStyle]}>
          <Metal height={KNOB_H} />
          <Text style={{ fontFamily: font.uiBold, fontSize: 15, letterSpacing: 0.6, color: color.accentInk }}>LOG ›</Text>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  track: {
    height: TRACK_H,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  labelWrap: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: KNOB_W,
  },
  knob: {
    position: 'absolute',
    left: INSET,
    top: (TRACK_H - 2 - KNOB_H) / 2,
    width: KNOB_W,
    height: KNOB_H,
    borderRadius: KNOB_H / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
