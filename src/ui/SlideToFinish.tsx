import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { isSlideComplete, slideFinishLabel, SLIDE_COMPLETE_AT } from '../domain/slideFinish';
import { useTheme } from '../theme/ThemeProvider';
import { LIQUID_EASE, LIQUID_MS } from './liquid';
import { Metal } from './Metal';

const TRACK_W = 132;
const TRACK_H = 36;
const KNOB = 30;
const INSET = 3;

interface Slide {
  x: SharedValue<number>;
  start: SharedValue<number>;
  max: SharedValue<number>;
  trackW: SharedValue<number>;
  done: SharedValue<boolean>;
  pour: SharedValue<number>;
}

interface SlideEvents {
  /** The knob was grabbed (a drag became active). */
  onGrab: () => void;
  /** The slide passed 90%; the pour starts now. */
  onSucceed: () => void;
  /** The pour finished. */
  onPoured: () => void;
}

// Module-level so the React Compiler lint sees no shared-value writes inside the component.
function buildPan(s: Slide, ev: SlideEvents) {
  return Gesture.Pan()
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12])
    .onStart(() => {
      'worklet';
      if (s.done.value) return;
      s.start.value = s.x.value;
      scheduleOnRN(ev.onGrab);
    })
    .onUpdate((e) => {
      'worklet';
      if (s.done.value) return;
      s.x.value = Math.min(s.max.value, Math.max(0, s.start.value + e.translationX));
    })
    .onEnd(() => {
      'worklet';
      if (s.done.value) return;
      if (isSlideComplete(s.x.value, s.max.value, SLIDE_COMPLETE_AT)) {
        s.done.value = true;
        s.x.value = withTiming(s.max.value, { duration: LIQUID_MS, easing: LIQUID_EASE });
        scheduleOnRN(ev.onSucceed);
        s.pour.value = withTiming(1, { duration: LIQUID_MS, easing: LIQUID_EASE }, (ok) => {
          if (ok) scheduleOnRN(ev.onPoured);
        });
      } else {
        s.x.value = withTiming(0, { duration: LIQUID_MS, easing: LIQUID_EASE });
      }
    });
}

function measure(s: Slide, width: number): void {
  s.trackW.value = width;
  s.max.value = Math.max(0, width - KNOB - INSET * 2);
}

/** Marks the slide done for a screen-reader finish. False if it was already done. */
function claim(s: Slide): boolean {
  if (s.done.value) return false;
  s.done.value = true;
  return true;
}

/**
 * Header slide-to-finish (DESIGN.md motion table). Drag the chrome knob right: below 90% of its
 * travel it springs back. Chrome trails the knob; at 90% it flows to the end of the track and
 * onComplete runs once.
 */
export function SlideToFinish({
  unlogged,
  haptics,
  onComplete,
  testID,
}: {
  unlogged: number;
  haptics: boolean;
  onComplete: () => void;
  testID?: string;
}) {
  const { color, font, metal } = useTheme();
  const [grabs, setGrabs] = useState(0);
  const [finished, setFinished] = useState(false);
  const [poured, setPoured] = useState(false);
  const slide: Slide = {
    x: useSharedValue(0),
    start: useSharedValue(0),
    max: useSharedValue(0),
    trackW: useSharedValue(TRACK_W),
    done: useSharedValue(false),
    pour: useSharedValue(0),
  };
  const { x, max, trackW, pour } = slide;

  // The gesture only flips state (setters are stable, so it is built once and survives the
  // once-a-second re-render while resting); these effects read the latest props through a ref.
  const latest = useRef({ haptics, onComplete });
  useEffect(() => {
    latest.current = { haptics, onComplete };
  });
  useEffect(() => {
    if (grabs > 0 && latest.current.haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  }, [grabs]);
  useEffect(() => {
    if (finished && latest.current.haptics) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  }, [finished]);
  useEffect(() => {
    if (poured) latest.current.onComplete();
  }, [poured]);

  const pan = useMemo(
    () =>
      buildPan(slide, {
        onGrab: () => setGrabs((n) => n + 1),
        onSucceed: () => setFinished(true),
        onPoured: () => setPoured(true),
      }),
    // Shared values are stable for the component's life; the gesture is built once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const onLayout = (e: LayoutChangeEvent) => measure(slide, e.nativeEvent.layout.width);

  const knobStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
    opacity: 1 - pour.value,
  }));
  const labelStyle = useAnimatedStyle(() => ({
    opacity: pour.value > 0 ? 1 : max.value > 0 ? Math.max(0, 1 - (x.value / max.value) * 1.2) : 1,
  }));
  // Chrome trails the knob while dragging (fading in over the first 12 px so it doesn't ring the
  // knob at rest), then flows to the end of the track as the pour runs.
  const fillStyle = useAnimatedStyle(() => {
    const trail = Math.min(trackW.value, x.value + KNOB + INSET * 2);
    return {
      opacity: pour.value > 0 ? 1 : Math.min(1, x.value / 12),
      width: trail + (trackW.value - trail) * pour.value,
    };
  });

  const label = finished ? 'DONE' : slideFinishLabel(unlogged);

  return (
    <GestureDetector gesture={pan}>
      <View
        testID={testID}
        onLayout={onLayout}
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Slide right to finish the workout"
        accessibilityActions={[{ name: 'activate', label: 'Finish workout' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'activate' && claim(slide)) onComplete();
        }}
        style={[styles.track, { backgroundColor: color.glassFill, borderColor: color.glassBorder }]}
      >
        <Animated.View pointerEvents="none" style={[styles.fill, { backgroundColor: metal.body[1] }, fillStyle]}>
          {/* Full track width: the SVG doesn't follow the animated width, so the fill reveals it instead. */}
          <View style={styles.fillMetal}>
            <Metal height={TRACK_H} rim={false} />
          </View>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.labelWrap, finished ? null : styles.labelPad, labelStyle]}>
          <Text
            numberOfLines={1}
            style={[
              styles.label,
              finished
                ? { fontFamily: font.uiBold, color: metal.ink, textShadowColor: metal.inkShadow, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 0 }
                : { fontFamily: font.mono, color: color.textDim },
            ]}
          >
            {label}
          </Text>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.knob, { backgroundColor: metal.body[2] }, knobStyle]}>
          <Metal height={KNOB} />
          <Text style={[styles.glyph, { fontFamily: font.uiBold, color: metal.ink }]}>›</Text>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  track: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: TRACK_H / 2,
    overflow: 'hidden',
  },
  fillMetal: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: TRACK_W,
  },
  labelWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelPad: {
    paddingLeft: KNOB,
  },
  label: {
    fontSize: 9,
    letterSpacing: 0.8,
  },
  knob: {
    position: 'absolute',
    left: INSET,
    top: INSET - StyleSheet.hairlineWidth,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: {
    fontSize: 18,
    lineHeight: 20,
    marginTop: -2,
  },
});
