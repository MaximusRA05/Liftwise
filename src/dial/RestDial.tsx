import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type LayoutAnimation,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { shouldBuzzOnExpiry } from '../domain/restTimer';
import { useTheme } from '../theme/ThemeProvider';
import { LIQUID_EASE, LIQUID_MS } from '../ui/liquid';
import { Metal } from '../ui/Metal';
import { Sheen } from '../ui/Sheen';
import { ChromeText } from '../ui/ChromeText';
import { Glass } from '../ui/Glass';
import { GlossButton } from '../ui/GlossButton';
import { Mono } from '../ui/Mono';

const AnimatedLine = Animated.createAnimatedComponent(Line);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const VIEW_W = 278;
const VIEW_H = 300;
const CX = 139;
const CY = 170;
const RADIUS = 125;
/** The arc sweeps 240 degrees: -120 at zero seconds, +120 at the full rest length. */
const SPAN_DEG = 120;
const TICK_EVERY_SEC = 2;
const MAJOR_EVERY_SEC = 30;
const ADJUST_SEC = 15;
/** Horizontal drag distance that counts as one 15 s step. */
const DRAG_PX_PER_STEP = 40;

export interface NextCard {
  /** 1-based ordinal of the focused set within its exercise. */
  ordinal: number;
  total: number;
  /** e.g. "Bench Press · 82.5 kg × 8". */
  title: string;
}

/** m:ss for a number of seconds. Partial seconds round up, so the readout never shows 0:00 early. */
export function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function angleOf(sec: number, total: number): number {
  return ((-SPAN_DEG + (2 * SPAN_DEG * sec) / total) * Math.PI) / 180;
}

function point(radius: number, angle: number): { x: number; y: number } {
  return { x: CX + radius * Math.sin(angle), y: CY - radius * Math.cos(angle) };
}

export interface RestDialProps {
  remainingSec: number;
  totalSec: number;
  /** Receives a change in seconds: -15 or +15 from the buttons, or a multiple of 15 from a drag. */
  onAdjust(deltaSec: number): void;
  onSkip(): void;
  next?: NextCard | null;
}

/** The rest timer dial. Ticks fade as the rest runs down, and the red needle marks the remaining time. */
export function RestDial({ remainingSec, totalSec, onAdjust, onSkip, next = null }: RestDialProps) {
  const { color, font } = useTheme();
  const total = Math.max(1, totalSec);
  // The needle cannot leave the arc, so a time past the full length (after +15 s) pins it to the end.
  const left = Math.min(total, Math.max(0, Math.ceil(remainingSec)));

  // A horizontal drag adds or removes 15 s per DRAG_PX_PER_STEP, applied once when the gesture ends.
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-8, 8])
        .onEnd((e) => {
          'worklet';
          const steps = Math.round(e.translationX / DRAG_PX_PER_STEP);
          if (steps !== 0) scheduleOnRN(onAdjust, steps * ADJUST_SEC);
        }),
    [onAdjust],
  );

  const ticks: React.ReactElement[] = [];
  const labels: React.ReactElement[] = [];
  for (let s = 0; s <= total; s += TICK_EVERY_SEC) {
    const angle = angleOf(s, total);
    const major = s % MAJOR_EVERY_SEC === 0;
    const outer = point(RADIUS, angle);
    const inner = point(RADIUS - (major ? 20 : 11), angle);
    const lit = s <= left;
    ticks.push(
      <Line
        key={`t${s}`}
        x1={outer.x}
        y1={outer.y}
        x2={inner.x}
        y2={inner.y}
        stroke={color.text}
        strokeOpacity={lit ? (major ? 0.95 : 0.6) : 0.12}
        strokeWidth={major ? 1.8 : 1.1}
      />,
    );
    if (major) {
      const at = point(RADIUS + 14, angle);
      labels.push(
        <SvgText
          key={`l${s}`}
          x={at.x}
          y={at.y + 3}
          fill={color.text}
          fillOpacity={0.45}
          fontSize={9}
          fontFamily={font.mono}
          textAnchor="middle"
        >
          {formatClock(s)}
        </SvgText>,
      );
    }
  }

  // The needle glides one second at a time (linear, matching the clock) and snaps on a +/-15 s adjust.
  const angle = useSharedValue(angleOf(left, total));
  const prevLeft = useRef(left);
  useEffect(() => {
    const target = angleOf(left, total);
    const ticked = prevLeft.current - left === 1;
    prevLeft.current = left;
    angle.value = ticked
      ? withTiming(target, { duration: 1000, easing: Easing.linear })
      : withTiming(target, { duration: 180, easing: Easing.out(Easing.cubic) });
  }, [left, total, angle]);

  const lineProps = useAnimatedProps(() => {
    const a = angle.value;
    return {
      x1: CX + (RADIUS + 4) * Math.sin(a),
      y1: CY - (RADIUS + 4) * Math.cos(a),
      x2: CX + (RADIUS - 34) * Math.sin(a),
      y2: CY - (RADIUS - 34) * Math.cos(a),
    };
  });
  const dotProps = useAnimatedProps(() => ({
    cx: CX + (RADIUS + 4) * Math.sin(angle.value),
    cy: CY - (RADIUS + 4) * Math.cos(angle.value),
  }));

  return (
    <View testID="rest-dial" style={styles.root}>
      <Mono style={styles.label}>REST:[ON]</Mono>

      <GestureDetector gesture={pan}>
        <View style={styles.dial}>
          <Svg width="100%" height={VIEW_H} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}>
            {ticks}
            {labels}
            <AnimatedLine animatedProps={lineProps} stroke={color.signal} strokeWidth={2} />
            <AnimatedCircle animatedProps={dotProps} r={3.5} fill={color.signal} />
          </Svg>
          <View pointerEvents="none" style={styles.readout}>
            <View style={styles.readoutBox}>
              <ChromeText size={64}>{formatClock(remainingSec)}</ChromeText>
            </View>
          </View>
        </View>
      </GestureDetector>

      <View style={styles.adjustRow}>
        <Pressable
          testID="rest-minus"
          accessibilityRole="button"
          accessibilityLabel="Remove 15 seconds"
          onPress={() => onAdjust(-ADJUST_SEC)}
          hitSlop={12}
        >
          <Mono style={styles.adjust}>−15S</Mono>
        </Pressable>
        <Mono style={styles.dots}>· · ·</Mono>
        <Pressable
          testID="rest-plus"
          accessibilityRole="button"
          accessibilityLabel="Add 15 seconds"
          onPress={() => onAdjust(ADJUST_SEC)}
          hitSlop={12}
        >
          <Mono style={styles.adjust}>+15S</Mono>
        </Pressable>
      </View>

      {next ? (
        <Glass style={styles.next}>
          <Mono style={[styles.nextKey, { color: color.textDim }]}>{`NEXT:[SET ${next.ordinal} / ${next.total}]`}</Mono>
          <Text style={[styles.nextTitle, { fontFamily: font.display, color: color.text }]}>
            {next.title.toUpperCase()}
          </Text>
        </Glass>
      ) : null}

      <View style={styles.skip}>
        <GlossButton label="Skip" variant="ghost" onPress={onSkip} testID="rest-skip" />
      </View>
    </View>
  );
}

export interface RestBarProps {
  remainingSec: number;
  totalSec: number;
  /** Epoch ms when the rest ends, and the time this render saw. Together they gate the pour and its haptic. */
  endsAt: number;
  now: number;
  haptics: boolean;
  next?: NextCard | null;
  onAdjust(deltaSec: number): void;
  onSkip(): void;
  /** Dismisses the GO face (tapping the bar). */
  onAcknowledge(): void;
  /** Reports the bar's rendered height, so the list can reserve room for it. */
  onHeightChange?(height: number): void;
}

const BAR_PAD = 14;
const OUT = Easing.out(Easing.cubic);

/** The bar rises in with the liquid appear: flat and wide, a slight counter-stretch, then rest. */
function barIn(): LayoutAnimation {
  'worklet';
  const step = (v: number, share: number) => withTiming(v, { duration: LIQUID_MS * share, easing: LIQUID_EASE });
  const through = (mid: number, end: number) => withSequence(step(mid, 0.55), step(end, 0.45));
  return {
    initialValues: { opacity: 0.4, transform: [{ translateY: 40 }, { scaleX: 1.06 }, { scaleY: 0.6 }] },
    animations: {
      opacity: withTiming(1, { duration: LIQUID_MS * 0.55, easing: LIQUID_EASE }),
      transform: [{ translateY: through(-2, 0) }, { scaleX: through(0.98, 1) }, { scaleY: through(1.04, 1) }],
    },
  };
}

/** The bar sinks away (acknowledge, skip, or a tick starting the next rest): stretches, then drops out. */
function barOut(): LayoutAnimation {
  'worklet';
  const half = (a: number, b: number) =>
    withSequence(
      withTiming(a, { duration: LIQUID_MS * 0.45, easing: LIQUID_EASE }),
      withTiming(b, { duration: LIQUID_MS * 0.55, easing: LIQUID_EASE }),
    );
  return {
    initialValues: { opacity: 1, transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] },
    animations: {
      opacity: withTiming(0, { duration: LIQUID_MS, easing: OUT }),
      transform: [{ translateY: half(20, 110) }, { scaleX: half(0.94, 0.86) }, { scaleY: half(1.08, 1.2) }],
    },
  };
}

/**
 * Compact glass bar pinned to the bottom of the workout screen. Tap it to open the full dial. When the
 * rest is over it turns to chrome GO until tapped. Mount it with a key per rest, so a new rest replaces
 * the old bar (the old one sinks while the new one rises).
 */
export function RestBar(props: RestBarProps) {
  const { color, font, metal } = useTheme();
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(false);
  const [sheenTick, setSheenTick] = useState(0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const done = props.remainingSec <= 0;

  // Height follows the content: it animates between the collapsed, expanded and GO layouts.
  const height = useSharedValue(-1);
  // 1 once the chrome is fully revealed. A restored GO starts at 1 (static); a live pour animates 0 -> 1.
  const pour = useSharedValue(done ? 1 : 0);
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  const dip = useSharedValue(1);

  // The effect reads the latest props through this ref, so it only runs when `done` flips.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  const wasDone = useRef(done);

  useEffect(() => {
    if (!done || wasDone.current) return;
    wasDone.current = true;
    const { haptics, endsAt, now } = latest.current;
    // A late observation means the app was backgrounded. The notification was the alert then.
    if (!shouldBuzzOnExpiry(endsAt, now)) {
      pour.value = 1;
      return;
    }
    pour.value = withTiming(1, { duration: LIQUID_MS, easing: LIQUID_EASE });
    const step = (v: number, share: number) => withTiming(v, { duration: LIQUID_MS * share, easing: LIQUID_EASE });
    sx.value = withSequence(step(1.03, 0.35), step(0.99, 0.35), step(1, 0.3));
    sy.value = withSequence(step(0.9, 0.35), step(1.03, 0.35), step(1, 0.3));
    setSheenTick(1);
    if (haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => undefined);
  }, [done, pour, sx, sy]);

  const setExpandedDip = (next: boolean) => {
    setExpanded(next);
    // The glass thins while the height moves. A transform only, separate from the height animation.
    dip.value = withSequence(
      withTiming(0.94, { duration: LIQUID_MS * 0.4, easing: LIQUID_EASE }),
      withTiming(1, { duration: LIQUID_MS * 0.6, easing: LIQUID_EASE }),
    );
  };

  const onContentLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    height.value = height.value < 0 ? h : withTiming(h, { duration: LIQUID_MS, easing: LIQUID_EASE });
    props.onHeightChange?.(h + BAR_PAD * 2 + 2);
  };

  const heightStyle = useAnimatedStyle(() => (height.value < 0 ? {} : { height: height.value }));
  const squashStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: sx.value }, { scaleY: sy.value * dip.value }],
  }));
  // Chrome is revealed from the bottom centre: its height grows from 0, anchored to the bottom.
  const revealStyle = useAnimatedStyle(() => ({ height: pour.value * size.h, opacity: Math.min(1, pour.value * 2) }));
  const inkStyle = useAnimatedStyle(() => ({ opacity: pour.value }));

  return (
    <Animated.View
      testID="rest-bar"
      pointerEvents="box-none"
      entering={barIn}
      exiting={barOut}
      style={[styles.anchor, { bottom: insets.bottom + 12 }]}
    >
      <Animated.View style={squashStyle}>
        <Glass
          style={styles.bar}
        >
          {done ? (
            <Animated.View pointerEvents="none" style={[styles.reveal, revealStyle]}>
              <View style={[styles.revealFill, { height: size.h }]}>
                <Metal height={size.h} />
                <Sheen trigger={sheenTick} strength={0.7} />
              </View>
            </Animated.View>
          ) : null}
          <Animated.View style={heightStyle}>
            <View
              style={styles.content}
              onLayout={(e) => {
                onContentLayout(e);
                const { width, height: h } = e.nativeEvent.layout;
                const w = width + BAR_PAD * 2;
                const hh = h + BAR_PAD * 2;
                if (w !== size.w || hh !== size.h) setSize({ w, h: hh });
              }}
            >
              {done ? (
                <View style={styles.go}>
                  <Animated.View style={[styles.goInner, inkStyle]}>
                    <Text style={{ fontFamily: font.displayHeavy, fontSize: 30, lineHeight: 32, color: metal.ink }}>GO</Text>
                    {props.next ? (
                      <Mono style={{ fontSize: 10, color: metal.ink, marginTop: 3 }}>
                        {`SET ${props.next.ordinal}/${props.next.total} · ${props.next.title.toUpperCase()}`}
                      </Mono>
                    ) : null}
                  </Animated.View>
                </View>
              ) : expanded ? (
                <>
                  <RestDial
                    remainingSec={props.remainingSec}
                    totalSec={props.totalSec}
                    onAdjust={props.onAdjust}
                    onSkip={props.onSkip}
                    next={props.next}
                  />
                  <Pressable
                    testID="rest-collapse"
                    accessibilityRole="button"
                    accessibilityLabel="Collapse rest timer"
                    onPress={() => setExpandedDip(false)}
                    style={styles.collapse}
                  >
                    <Mono style={{ fontSize: 10, color: color.textDim }}>COLLAPSE</Mono>
                  </Pressable>
                </>
              ) : (
                <View style={styles.header}>
                  <Pressable
                    testID="rest-toggle"
                    accessibilityRole="button"
                    accessibilityLabel="Expand rest timer"
                    onPress={() => setExpandedDip(true)}
                    style={styles.headerTap}
                  >
                    <Mono style={{ fontSize: 10, color: color.textDim }}>REST:[ON]</Mono>
                    <Text style={{ fontFamily: font.display, fontSize: 26, color: color.text, marginLeft: 10 }}>
                      {formatClock(props.remainingSec)}
                    </Text>
                  </Pressable>
                  <GlossButton label="Skip" variant="ghost" onPress={props.onSkip} testID="rest-skip-bar" />
                </View>
              )}
            </View>
          </Animated.View>
          {done ? (
            <Pressable
              testID="rest-go"
              accessibilityRole="button"
              accessibilityLabel="Rest over. Go to the next set"
              onPress={props.onAcknowledge}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
        </Glass>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: 'absolute',
    left: 12,
    right: 12,
  },
  bar: {
    padding: BAR_PAD,
  },
  // Measured at its natural height; the wrapper above animates to it. Clipped by the glass shape.
  content: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
  },
  reveal: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  revealFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  go: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  goInner: {
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  root: {
    alignItems: 'stretch',
  },
  label: {
    fontSize: 10,
    opacity: 0.55,
    alignSelf: 'center',
  },
  dial: {
    height: VIEW_H,
    width: '100%',
  },
  readout: {
    position: 'absolute',
    top: 150,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  readoutBox: {
    width: 200,
  },
  adjustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginTop: 4,
  },
  adjust: {
    fontSize: 11,
  },
  dots: {
    fontSize: 10,
    opacity: 0.55,
  },
  next: {
    borderRadius: 20,
    padding: 14,
    marginTop: 8,
  },
  nextKey: {
    fontSize: 10,
  },
  nextTitle: {
    fontSize: 22,
    marginTop: 4,
  },
  skip: {
    marginTop: 12,
    alignSelf: 'flex-start',
  },
  collapse: {
    alignSelf: 'center',
    marginTop: 10,
  },
});
