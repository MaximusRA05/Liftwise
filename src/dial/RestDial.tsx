import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type LayoutAnimation,
  type SharedValue,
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
const VIEW_H = 228;
const CX = 139;
const CY = 132;
const RADIUS = 112;
/** The arc sweeps 240 degrees: -120 at zero seconds, +120 at the full rest length. */
const SPAN_DEG = 120;
const TICK_EVERY_SEC = 2;
const MAJOR_EVERY_SEC = 30;
const ADJUST_SEC = 15;
/** Dragging the dial snaps the remaining time to this many seconds. */
const DRAG_SNAP_SEC = 5;
/** The shortest rest a drag can set; 0 would end the rest by accident. */
const DRAG_MIN_SEC = 5;
/** Maximum rest time via infinite dial spin or keyboard input (59:59). */
const MAX_REST_SEC = 3599;
/** Degrees of continuous rotation per 5-second step (360° = 2:30). */
const DEG_PER_STEP = 12;

/** Parses number-pad digits: 1-2 digits as seconds ("90" -> 90s), 3-4 digits as MMSS ("130" -> 1m30s = 90s). */
function parseTimerDigits(raw: string): number | null {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  const n = Number(digits);
  if (!Number.isFinite(n) || n <= 0) return null;
  const sec = digits.length <= 2 ? n : Math.floor(n / 100) * 60 + (n % 100);
  return Math.max(DRAG_MIN_SEC, Math.min(MAX_REST_SEC, sec));
}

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
  onCollapse?(): void;
  next?: NextCard | null;
  /** Selection tick for each step while dragging the dial. */
  haptics?: boolean;
}

interface DialShared {
  w: SharedValue<number>;
  lastDeg: SharedValue<number>;
  accumDeg: SharedValue<number>;
  grabbed: SharedValue<boolean>;
}

// Module-level so the React Compiler lint sees no shared-value writes inside the component.
function buildDialPan(d: DialShared, report: (accumDeg: number, phase: 'start' | 'move' | 'end') => void) {
  return Gesture.Pan()
    .minDistance(4)
    .onUpdate((e) => {
      'worklet';
      const k = Math.min(d.w.value / VIEW_W, 1);
      const cx = (d.w.value - VIEW_W * k) / 2 + CX * k;
      const cy = CY * k;
      const deg = (Math.atan2(e.x - cx, -(e.y - cy)) * 180) / Math.PI;
      if (!d.grabbed.value) {
        d.grabbed.value = true;
        d.lastDeg.value = deg;
        d.accumDeg.value = 0;
        scheduleOnRN(report, 0, 'start');
        return;
      }
      let delta = deg - d.lastDeg.value;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      d.lastDeg.value = deg;
      d.accumDeg.value += delta;
      scheduleOnRN(report, d.accumDeg.value, 'move');
    })
    .onFinalize(() => {
      'worklet';
      if (!d.grabbed.value) return;
      d.grabbed.value = false;
      scheduleOnRN(report, d.accumDeg.value, 'end');
    });
}

function measureDial(d: DialShared, width: number): void {
  d.w.value = width;
}
/** The rest timer dial. Ticks fade as the rest runs down, and the red needle marks the remaining time. */
export function RestDial({ remainingSec, totalSec, onAdjust, onSkip, onCollapse, next = null, haptics = false }: RestDialProps) {
  const { color, font, radius } = useTheme();
  const baseTotal = Math.max(1, totalSec);
  const realLeft = Math.max(0, Math.ceil(remainingSec));
  // While a finger is on the dial, the time it points at is shown live. Nothing is saved until release.
  const [preview, setPreview] = useState<number | null>(null);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const left = preview ?? realLeft;
  // Scale expands smoothly when spinning infinitely or typing past the original rest length.
  const displayTotal = Math.max(baseTotal, Math.ceil(left / 30) * 30);

  // The gesture is built once and only reports continuous angular delta. The rest is read from this ref.
  const live = useRef({ realLeft, onAdjust, haptics, startSec: realLeft, preview: null as number | null });
  useEffect(() => {
    live.current = { ...live.current, realLeft, onAdjust, haptics };
  });
  const handleSpin = useCallback((accumDeg: number, phase: 'start' | 'move' | 'end') => {
    const s = live.current;
    if (phase === 'start') {
      live.current = { ...s, startSec: s.realLeft };
      return;
    }
    const steps = Math.round(accumDeg / DEG_PER_STEP);
    const raw = s.startSec + steps * DRAG_SNAP_SEC;
    const sec = Math.max(DRAG_MIN_SEC, Math.min(MAX_REST_SEC, Math.round(raw / DRAG_SNAP_SEC) * DRAG_SNAP_SEC));
    if (phase === 'end') {
      live.current = { ...s, preview: null };
      setPreview(null);
      const delta = sec - s.realLeft;
      if (delta !== 0) s.onAdjust(delta);
      return;
    }
    if (s.preview === sec) return;
    live.current = { ...s, preview: sec };
    setPreview(sec);
    if (s.haptics) Haptics.selectionAsync().catch(() => undefined);
  }, []);

  const committedRef = useRef(false);
  useEffect(() => {
    if (typing) committedRef.current = false;
  }, [typing]);

  const commitTyped = () => {
    if (committedRef.current) return;
    committedRef.current = true;
    const parsed = parseTimerDigits(draft);
    setTyping(false);
    setDraft('');
    if (parsed !== null) {
      const delta = parsed - realLeft;
      if (delta !== 0) onAdjust(delta);
    }
  };

  const dial: DialShared = {
    w: useSharedValue(VIEW_W),
    lastDeg: useSharedValue(0),
    accumDeg: useSharedValue(0),
    grabbed: useSharedValue(false),
  };
  // Continuous infinite spin round the dial: 5 s steps, wraps seamlessly past 360°.
  const pan = useMemo(
    // eslint-disable-next-line react-hooks/refs -- handleSpin reads its ref only when the gesture fires
    () => buildDialPan(dial, handleSpin),
    // Shared values are stable for the component's life; the gesture is built once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handleSpin],
  );

  // Adapt tick density when displayTotal grows large from infinite spinning.
  const tickStep = displayTotal > 600 ? 15 : displayTotal > 240 ? 5 : TICK_EVERY_SEC;
  const majorStep = displayTotal > 600 ? 120 : displayTotal > 240 ? 60 : MAJOR_EVERY_SEC;

  // Precompute tick & label geometry only when the scale changes, not every second.
  const tickGeo = useMemo(() => {
    const items: {
      s: number;
      major: boolean;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      lx: number;
      ly: number;
    }[] = [];
    for (let s = 0; s <= displayTotal; s += tickStep) {
      const a = angleOf(s, displayTotal);
      const major = s % majorStep === 0;
      const outer = point(RADIUS, a);
      const inner = point(RADIUS - (major ? 20 : 11), a);
      const at = major ? point(RADIUS + 14, a) : outer;
      items.push({ s, major, x1: outer.x, y1: outer.y, x2: inner.x, y2: inner.y, lx: at.x, ly: at.y + 3 });
    }
    return items;
  }, [displayTotal, tickStep, majorStep]);

  const labels = useMemo(
    () =>
      tickGeo
        .filter((t) => t.major)
        .map((t) => (
          <SvgText
            key={`l${t.s}`}
            x={t.lx}
            y={t.ly}
            fill={color.text}
            fillOpacity={0.45}
            fontSize={9}
            fontFamily={font.mono}
            textAnchor="middle"
          >
            {formatClock(t.s)}
          </SvgText>
        )),
    [tickGeo, color.text, font.mono],
  );

  const ticks = tickGeo.map((t) => {
    const lit = t.s <= left;
    return (
      <Line
        key={`t${t.s}`}
        x1={t.x1}
        y1={t.y1}
        x2={t.x2}
        y2={t.y2}
        stroke={color.text}
        strokeOpacity={lit ? (t.major ? 0.95 : 0.6) : 0.12}
        strokeWidth={t.major ? 1.8 : 1.1}
      />
    );
  });

  // The needle glides one second at a time (linear, matching the clock) and snaps on a +/-15 s adjust.
  const angle = useSharedValue(angleOf(left, displayTotal));
  const prevLeft = useRef(left);
  useEffect(() => {
    const target = angleOf(left, displayTotal);
    const ticked = prevLeft.current - left === 1;
    prevLeft.current = left;
    angle.value = ticked
      ? withTiming(target, { duration: 1000, easing: Easing.linear })
      : withTiming(target, { duration: preview !== null ? 90 : 180, easing: Easing.out(Easing.cubic) });
  }, [left, displayTotal, angle, preview]);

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
      <View style={styles.sheetHead}>
        <Mono style={[styles.label, { color: color.textDim }]}>REST:[ON]</Mono>
        <Mono style={[styles.label, { color: color.textDim }]}>{`TOTAL ${formatClock(displayTotal)}`}</Mono>
      </View>

      <GestureDetector gesture={pan}>
        <View style={styles.dial} onLayout={(e) => measureDial(dial, e.nativeEvent.layout.width)}>
          <Svg width="100%" height={VIEW_H} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}>
            {ticks}
            {labels}
            <AnimatedLine animatedProps={lineProps} stroke={color.signal} strokeWidth={2} />
            <AnimatedCircle animatedProps={dotProps} r={3.5} fill={color.signal} />
          </Svg>
          <View style={styles.readout}>
            {typing ? (
              <View style={styles.typeWrap}>
                <TextInput
                  testID="rest-time-input"
                  value={draft}
                  onChangeText={setDraft}
                  keyboardType="number-pad"
                  returnKeyType="done"
                  autoFocus
                  maxLength={4}
                  placeholder={formatClock(realLeft)}
                  placeholderTextColor={color.textDim}
                  onSubmitEditing={commitTyped}
                  onBlur={commitTyped}
                  style={[
                    styles.typeInput,
                    {
                      fontFamily: font.displayHeavy,
                      color: color.text,
                      borderColor: color.signal,
                      borderRadius: radius.md,
                      backgroundColor: color.bg,
                    },
                  ]}
                />
                <Mono style={[styles.typeHint, { color: color.textDim }]}>SEC OR MMSS</Mono>
              </View>
            ) : (
              <Pressable
                testID="rest-edit-time"
                accessibilityRole="button"
                accessibilityLabel="Type rest time"
                onPress={() => {
                  setDraft('');
                  setTyping(true);
                }}
                hitSlop={8}
                style={styles.readoutBox}
              >
                <ChromeText size={64} align="center">{formatClock(preview ?? remainingSec)}</ChromeText>
              </Pressable>
            )}
          </View>
        </View>
      </GestureDetector>

      <View style={styles.adjustRow}>
        <Pressable
          testID="rest-minus"
          accessibilityRole="button"
          accessibilityLabel="Remove 15 seconds"
          onPress={() => onAdjust(-ADJUST_SEC)}
          hitSlop={8}
        >
          <Glass style={styles.adjustPill}>
            <Mono style={styles.adjust}>−15S</Mono>
          </Glass>
        </Pressable>
        <Mono style={[styles.dots, { color: color.textDim }]}>DRAG THE DIAL</Mono>
        <Pressable
          testID="rest-plus"
          accessibilityRole="button"
          accessibilityLabel="Add 15 seconds"
          onPress={() => onAdjust(ADJUST_SEC)}
          hitSlop={8}
        >
          <Glass style={styles.adjustPill}>
            <Mono style={styles.adjust}>+15S</Mono>
          </Glass>
        </Pressable>
      </View>

      {next ? (
        <Glass style={styles.next}>
          <View style={styles.nextCopy}>
            <Mono style={[styles.nextKey, { color: color.textDim }]}>{`NEXT:[SET ${next.ordinal} / ${next.total}]`}</Mono>
            <Text style={[styles.nextTitle, { fontFamily: font.display, color: color.text }]} numberOfLines={1}>
              {next.title}
            </Text>
          </View>
          <Mono style={[styles.nextArrow, { color: color.textDim }]}>→</Mono>
        </Glass>
      ) : null}

      <View style={styles.sheetFooter}>
        {onCollapse ? (
          <View style={styles.footerBtn}>
            <GlossButton label="Collapse" variant="ghost" onPress={onCollapse} testID="rest-collapse" />
          </View>
        ) : null}
        <View style={styles.footerBtn}>
          <GlossButton label="Skip rest" variant="ghost" onPress={onSkip} testID="rest-skip" />
        </View>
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
const IN = Easing.in(Easing.cubic);
const SHEET_SLIDE_Y = 560;
const SHEET_OPEN_MS = 240;
const SHEET_CLOSE_MS = 200;

// Module-level helpers so React Compiler lint sees no shared-value writes inside component callbacks/effects.
function resetSheet(sheetY: SharedValue<number>, scrimOpacity: SharedValue<number>): void {
  sheetY.value = SHEET_SLIDE_Y;
  scrimOpacity.value = 0;
}

function animateSheetOpen(sheetY: SharedValue<number>, scrimOpacity: SharedValue<number>): void {
  sheetY.value = SHEET_SLIDE_Y;
  scrimOpacity.value = 0;
  sheetY.value = withTiming(0, { duration: SHEET_OPEN_MS, easing: OUT });
  scrimOpacity.value = withTiming(0.78, { duration: SHEET_OPEN_MS, easing: OUT });
}

function animateSheetClose(
  sheetY: SharedValue<number>,
  scrimOpacity: SharedValue<number>,
  onDone: () => void,
): void {
  scrimOpacity.value = withTiming(0, { duration: SHEET_CLOSE_MS, easing: IN });
  sheetY.value = withTiming(SHEET_SLIDE_Y, { duration: SHEET_CLOSE_MS, easing: IN }, (finished) => {
    'worklet';
    if (finished) scheduleOnRN(onDone);
  });
}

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
  const { color, font, metal, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const [sheetMounted, setSheetMounted] = useState(false);
  const [sheenTick, setSheenTick] = useState(0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const done = props.remainingSec <= 0;
  const progress = props.totalSec > 0 ? Math.max(0, Math.min(1, props.remainingSec / props.totalSec)) : 0;

  // 1 once the chrome is fully revealed. A restored GO starts at 1 (static); a live pour animates 0 -> 1.
  const pour = useSharedValue(done ? 1 : 0);
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  // GPU-only sheet animation: translateY + scrim opacity (zero layout/height animation).
  const sheetY = useSharedValue(SHEET_SLIDE_Y);
  const scrimOpacity = useSharedValue(0);

  // The effect reads the latest props through this ref, so it only runs when `done` flips.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  const wasDone = useRef(done);

  useEffect(() => {
    if (!done || wasDone.current) return;
    wasDone.current = true;
    setSheetMounted(false);
    resetSheet(sheetY, scrimOpacity);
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
  }, [done, pour, sx, sy, sheetY, scrimOpacity]);

  const finishClose = useCallback(() => {
    setSheetMounted(false);
  }, []);

  const openSheet = useCallback(() => {
    setSheetMounted(true);
    animateSheetOpen(sheetY, scrimOpacity);
  }, [sheetY, scrimOpacity]);

  const closeSheet = useCallback(() => {
    animateSheetClose(sheetY, scrimOpacity, finishClose);
  }, [sheetY, scrimOpacity, finishClose]);

  const onBarLayout = (e: LayoutChangeEvent) => {
    const { width, height: h } = e.nativeEvent.layout;
    const hh = Math.ceil(h + 2);
    props.onHeightChange?.(hh);
    if (width !== size.w || hh !== size.h) setSize({ w: width, h: hh });
  };

  const squashStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: sx.value }, { scaleY: sy.value }],
  }));
  // Chrome is revealed from the bottom centre: its height grows from 0, anchored to the bottom.
  const revealStyle = useAnimatedStyle(() => ({ height: pour.value * size.h, opacity: Math.min(1, pour.value * 2) }));
  const inkStyle = useAnimatedStyle(() => ({ opacity: pour.value }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrimOpacity.value }));
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: sheetY.value }] }));

  return (
    <>
      <Animated.View
        testID="rest-bar"
        pointerEvents="box-none"
        entering={barIn}
        exiting={barOut}
        style={[styles.anchor, { bottom: insets.bottom + 12 }]}
      >
        <Animated.View style={[styles.frame, squashStyle]} onLayout={onBarLayout}>
          <Glass
            fallback
            style={[
              styles.bar,
              { backgroundColor: color.sheet, borderRadius: radius.lg },
            ]}
          >
            {!done ? (
              <View pointerEvents="none" style={[styles.progressRail, { backgroundColor: color.glassBorder }]}>
                <View style={[styles.progressFill, { width: `${progress * 100}%`, backgroundColor: color.accent }]} />
              </View>
            ) : null}
            {done ? (
              <Animated.View pointerEvents="none" style={[styles.reveal, revealStyle]}>
                <View style={[styles.revealFill, { height: size.h }]}>
                  <Metal height={size.h} />
                  <Sheen trigger={sheenTick} strength={0.7} />
                </View>
              </Animated.View>
            ) : null}
            {done ? (
              <View style={styles.go}>
                <Animated.View style={[styles.goInner, inkStyle]}>
                  <Text style={{ fontFamily: font.displayHeavy, fontSize: 30, lineHeight: 32, color: metal.ink }}>GO</Text>
                  {props.next ? (
                    <Mono style={{ fontSize: 10, color: metal.ink, marginTop: 3 }} numberOfLines={1}>
                      {`SET ${props.next.ordinal}/${props.next.total} · ${props.next.title.toUpperCase()}`}
                    </Mono>
                  ) : null}
                </Animated.View>
              </View>
            ) : (
              <View style={styles.header}>
                <Pressable
                  testID="rest-toggle"
                  accessibilityRole="button"
                  accessibilityLabel="Expand rest timer"
                  onPress={openSheet}
                  style={styles.headerTap}
                >
                  <Mono style={[styles.collapsedLabel, { color: color.textDim }]}>REST · TAP TO EXPAND</Mono>
                  <Text style={[styles.collapsedClock, { fontFamily: font.displayHeavy, color: color.text }]}>
                    {formatClock(props.remainingSec)}
                  </Text>
                </Pressable>
                <View style={styles.collapsedActions}>
                  <Pressable
                    testID="rest-minus-bar"
                    accessibilityRole="button"
                    accessibilityLabel="Remove 15 seconds"
                    onPress={() => props.onAdjust(-ADJUST_SEC)}
                    hitSlop={6}
                  >
                    <Glass style={styles.miniPill}>
                      <Mono style={styles.miniPillText}>−15</Mono>
                    </Glass>
                  </Pressable>
                  <Pressable
                    testID="rest-plus-bar"
                    accessibilityRole="button"
                    accessibilityLabel="Add 15 seconds"
                    onPress={() => props.onAdjust(ADJUST_SEC)}
                    hitSlop={6}
                  >
                    <Glass style={styles.miniPill}>
                      <Mono style={styles.miniPillText}>+15</Mono>
                    </Glass>
                  </Pressable>
                  <GlossButton label="Skip" variant="ghost" onPress={props.onSkip} testID="rest-skip-bar" />
                </View>
              </View>
            )}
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

      {sheetMounted && !done ? (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color.bg }, scrimStyle]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Collapse rest timer"
              onPress={closeSheet}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
          <Animated.View pointerEvents="box-none" style={[styles.anchor, styles.anchorSheet, sheetStyle]}>
            <View style={styles.frame}>
              <Glass
                fallback
                style={[
                  styles.bar,
                  styles.sheetBar,
                  { backgroundColor: color.sheet, paddingBottom: insets.bottom + 16 },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Collapse rest timer"
                  onPress={closeSheet}
                  hitSlop={12}
                  style={styles.handleHit}
                >
                  <View style={[styles.handle, { backgroundColor: color.lineStrong }]} />
                </Pressable>
                <RestDial
                  remainingSec={props.remainingSec}
                  totalSec={props.totalSec}
                  onAdjust={props.onAdjust}
                  onSkip={props.onSkip}
                  onCollapse={closeSheet}
                  next={props.next}
                  haptics={props.haptics}
                />
              </Glass>
            </View>
          </Animated.View>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: 'absolute',
    left: 12,
    right: 12,
    alignItems: 'center',
  },
  anchorSheet: {
    left: 0,
    right: 0,
    bottom: 0,
  },
  frame: {
    width: '100%',
    maxWidth: 440,
  },
  bar: {
    padding: BAR_PAD,
  },
  sheetBar: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    paddingTop: 10,
    paddingHorizontal: 16,
  },
  progressRail: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
  },
  progressFill: {
    height: '100%',
  },
  handleHit: {
    alignItems: 'center',
    paddingVertical: 4,
    marginBottom: 8,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 999,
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
    gap: 8,
  },
  headerTap: {
    flexShrink: 1,
  },
  collapsedLabel: {
    fontSize: 9,
  },
  collapsedClock: {
    fontSize: 28,
    lineHeight: 30,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  collapsedActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  miniPillText: {
    fontSize: 10,
  },
  root: {
    alignItems: 'stretch',
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  label: {
    fontSize: 10,
  },
  dial: {
    height: VIEW_H,
    width: '100%',
  },
  readout: {
    position: 'absolute',
    top: 104,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  readoutBox: {
    width: 180,
    alignItems: 'center',
  },
  typeWrap: {
    alignItems: 'center',
  },
  typeInput: {
    width: 148,
    height: 64,
    fontSize: 48,
    textAlign: 'center',
    borderWidth: 1,
    paddingVertical: 0,
    paddingHorizontal: 8,
  },
  typeHint: {
    fontSize: 9,
    marginTop: 4,
  },
  adjustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginTop: 4,
  },
  adjustPill: {
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  adjust: {
    fontSize: 11,
  },
  dots: {
    fontSize: 9,
  },
  next: {
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  nextCopy: {
    flex: 1,
  },
  nextKey: {
    fontSize: 9,
  },
  nextTitle: {
    fontSize: 19,
    marginTop: 2,
    textTransform: 'uppercase',
  },
  nextArrow: {
    fontSize: 11,
  },
  sheetFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
    paddingHorizontal: 4,
  },
  footerBtn: {
    alignItems: 'center',
  },
});