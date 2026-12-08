import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  createAnimatedComponent,
  Easing,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Line, Text as SvgText } from 'react-native-svg';
import { runOnUI, scheduleOnRN } from 'react-native-worklets';
import { snap, ticksBetween, type DialScale } from '../domain/dialScale';
import { rulerAdvance, RULER_PX_PER_STEP } from '../domain/rowRuler';
import { useTheme } from '../theme/ThemeProvider';
import { LIQUID_EASE, LIQUID_MS } from '../ui/liquid';

const W = 128;
const H = 212;
const MID = H / 2;
/** Ticks are drawn this many steps either side of the value; the rest is clipped by the ruler. */
const VISIBLE_STEPS = 30;
/** Re-centre the tick window after the drag moves this many steps. */
const RECENTRE_STEPS = 10;
const TICK_LEN = { major: 22, mid: 14, minor: 8 };
const EDGE = 10;
/** Radius of the arc the ticks sit on: the ruler bows out at the red line. */
const ARC_R = 150;
/** Left part of the ruler reserved for the live value readout. */
const READOUT_W = 58;
const SNAP_MS = 140;
const HAPTIC_MIN_GAP_MS = 16;
const SCALE_FROM = 0.25;

const AnimatedLine = createAnimatedComponent(Line);
const AnimatedLabel = createAnimatedComponent(SvgText);

export interface RulerCellProps {
  /** The cell content (the existing pressable). */
  children: React.ReactNode;
  /** Layout style of the cell (flex etc). */
  style?: StyleProp<ViewStyle>;
  /** False leaves the cell exactly as it was: no gesture, no ruler. */
  enabled: boolean;
  /** Where the ruler opens, in display units. */
  value: number;
  scale: DialScale;
  haptics: boolean;
  format(v: number): string;
  /** Final snapped display value, once per drag, when it differs from `value`. */
  onCommit(v: number): void;
}

interface Js {
  haptics: boolean;
  onCommit(v: number): void;
  start: number;
  lastHaptic: number;
}

function isMultiple(v: number, unit: number): boolean {
  const q = v / unit;
  return Math.abs(q - Math.round(q)) < 1e-6;
}

/**
 * A set-row cell with a pop-out ruler: a vertical drag on it (up = more) opens a small ruler over the
 * row, ticks slide under the red line, and on release the ruler tucks back and the value is committed.
 */
export function RulerCell({ children, style, enabled, value, scale, haptics, format, onCommit }: RulerCellProps) {
  const raw = useSharedValue(value);
  const lastSnap = useSharedValue(value);
  const dragging = useSharedValue(false);
  const show = useSharedValue(0);
  const lastY = useSharedValue(0);

  const jsRef = useRef<Js>({ haptics, onCommit, start: value, lastHaptic: 0 });
  useEffect(() => {
    jsRef.current.haptics = haptics;
    jsRef.current.onCommit = onCommit;
    jsRef.current.start = value;
  });
  // Runs on the JS thread from the gesture, never during render, so reading the ref is safe.
  // The snapped value under the line while dragging, shown large beside it. Null at rest.
  const [live, setLive] = useState<number | null>(null);
  const tick = useCallback(
    (prev: number, next: number) => {
      setLive(next);
      const js = jsRef.current;
      if (!js.haptics || ticksBetween(prev, next, scale) === 0) return;
      const now = Date.now();
      if (now - js.lastHaptic < HAPTIC_MIN_GAP_MS) return;
      js.lastHaptic = now;
      Haptics.selectionAsync().catch(() => undefined);
    },
    [scale],
  );
  const [open, setOpen] = useState(false);
  const begin = useCallback(() => setOpen(true), []);
  const finish = useCallback((final: number) => {
    setOpen(false);
    setLive(null);
    const js = jsRef.current;
    if (Math.abs(final - js.start) > 1e-9) js.onCommit(final);
  }, []);

  const state = useMemo<RulerState>(
    () => ({ raw, lastSnap, dragging, show, lastY }),
    [raw, lastSnap, dragging, show, lastY],
  );
  // The callbacks read the latest props through a ref, on the JS thread from the gesture, never during
  // render. The compiler lint cannot see that.
  const pan = useMemo(
    // eslint-disable-next-line react-hooks/refs
    () => makePan(enabled, scale, state, begin, tick, finish),
    [enabled, scale, state, begin, tick, finish],
  );

  // Follows the stored value between drags (a dial edit, a toggle). Skipped while dragging.
  useEffect(() => {
    runOnUI(followValue)(raw, lastSnap, dragging, value);
  }, [raw, lastSnap, dragging, value]);

  return (
    <View style={[style, enabled ? styles.lifted : null, open ? styles.raised : null]}>
      <GestureDetector gesture={pan}>
        <View collapsable={false} style={styles.fill}>
          {children}
        </View>
      </GestureDetector>
      {enabled ? <Ruler raw={raw} show={show} value={value} live={live ?? value} scale={scale} format={format} /> : null}
    </View>
  );
}

interface RulerState {
  raw: SharedValue<number>;
  lastSnap: SharedValue<number>;
  dragging: SharedValue<boolean>;
  show: SharedValue<number>;
  /** Pan translationY at the previous update, to get the per-event delta. */
  lastY: SharedValue<number>;
}

/** Pan gesture on the UI thread. Everything it calls is a worklet; JS work goes through scheduleOnRN. */
function makePan(
  enabled: boolean,
  scale: DialScale,
  { raw, lastSnap, dragging, show, lastY }: RulerState,
  begin: () => void,
  tick: (prev: number, next: number) => void,
  finish: (final: number) => void,
) {
  return Gesture.Pan()
    .enabled(enabled)
    .activeOffsetY([-6, 6])
    .failOffsetX([-12, 12])
    .onStart((e) => {
      'worklet';
      dragging.value = true;
      scheduleOnRN(begin);
      lastY.value = e.translationY;
      show.value = withTiming(1, { duration: LIQUID_MS, easing: LIQUID_EASE });
    })
    .onUpdate((e) => {
      'worklet';
      const dy = e.translationY - lastY.value;
      lastY.value = e.translationY;
      raw.value = rulerAdvance(raw.value, dy, e.velocityY, scale);
      const next = snap(raw.value, scale);
      if (next !== lastSnap.value) {
        const prev = lastSnap.value;
        lastSnap.value = next;
        scheduleOnRN(tick, prev, next);
      }
    })
    .onEnd(() => {
      'worklet';
      const end = snap(raw.value, scale);
      raw.value = withTiming(end, { duration: SNAP_MS, easing: Easing.out(Easing.ease) });
      lastSnap.value = end;
      show.value = withTiming(0, { duration: LIQUID_MS, easing: LIQUID_EASE });
      scheduleOnRN(finish, end);
    })
    .onFinalize(() => {
      'worklet';
      dragging.value = false;
    });
}

function followValue(raw: SharedValue<number>, lastSnap: SharedValue<number>, dragging: SharedValue<boolean>, v: number) {
  'worklet';
  if (dragging.value) return;
  lastSnap.value = v;
  raw.value = v;
}

interface RulerProps {
  /** Value shown in the readout beside the line. */
  live: number;
  raw: SharedValue<number>;
  show: SharedValue<number>;
  value: number;
  scale: DialScale;
  format(v: number): string;
}

/** The ruler body. Always mounted for an eligible cell; only its opacity and scale animate. */
function Ruler({ raw, show, value, live, scale, format }: RulerProps) {
  const { color, font, radius } = useTheme();
  // The tick window is re-centred on the drag every RECENTRE_STEPS, so ticks never run out mid-drag.
  // raw follows `value` between drags, so this also re-centres after outside edits.
  const [centreValue, setCentreValue] = useState(value);
  const centreShared = useSharedValue(value);
  useAnimatedReaction(
    () => raw.value,
    (r) => {
      if (Math.abs(r - centreShared.value) >= RECENTRE_STEPS * scale.step) {
        centreShared.value = r;
        scheduleOnRN(setCentreValue, r);
      }
    },
  );
  const style = useAnimatedStyle(() => ({
    opacity: show.value,
    transform: [{ scaleY: SCALE_FROM + (1 - SCALE_FROM) * show.value }],
  }));

  // A fixed pool of tick slots keyed by grid index modulo the pool size, so slots are re-indexed
  // rather than unmounted. Labels are keyed by value (Android SVG text does not repaint otherwise).
  const centre = Math.round(centreValue / scale.step);
  const pool = VISIBLE_STEPS * 2 + 1;
  const slots: { i: number; v: number; inRange: boolean }[] = [];
  for (let i = centre - VISIBLE_STEPS; i <= centre + VISIBLE_STEPS; i++) {
    const v = Number((i * scale.step).toFixed(scale.decimals));
    slots.push({ i, v, inRange: v >= scale.min - 1e-9 && v <= scale.max + 1e-9 });
  }
  const slotKey = (i: number) => ((i % pool) + pool) % pool;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.ruler,
        { backgroundColor: color.bg, borderColor: color.glassBorder, borderRadius: radius.lg },
        style,
      ]}
    >
      <Svg width={W} height={H}>
        {slots.map(({ i, v, inRange }) => {
          const major = isMultiple(v, scale.major);
          const mid = !major && isMultiple(v, scale.mid);
          return (
            <RulerTick
              key={`t${slotKey(i)}`}
              index={i}
              step={scale.step}
              raw={raw}
              length={major ? TICK_LEN.major : mid ? TICK_LEN.mid : TICK_LEN.minor}
              opacity={inRange ? (major ? 0.95 : mid ? 0.6 : 0.3) : 0}
              color={color.text}
            />
          );
        })}
        {slots
          .filter(({ v, inRange }) => inRange && isMultiple(v, scale.major))
          .map(({ i, v }) => (
            <RulerLabel
              key={`l${i}`}
              index={i}
              step={scale.step}
              raw={raw}
              text={format(v)}
              fontFamily={font.mono}
              color={color.text}
            />
          ))}
        <Line x1={READOUT_W} y1={MID} x2={W} y2={MID} stroke={color.signal} strokeWidth={2} />
      </Svg>
      <View style={[styles.readout, { borderColor: color.signal, backgroundColor: color.bg }]}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: font.displayHeavy, fontSize: 22, color: color.text }}>
          {format(live)}
        </Text>
      </View>
    </Animated.View>
  );
}

function RulerTick({
  index,
  step,
  raw,
  length,
  opacity,
  color,
}: {
  index: number;
  step: number;
  raw: SharedValue<number>;
  length: number;
  opacity: number;
  color: string;
}) {
  const animatedProps = useAnimatedProps(() => {
    'worklet';
    // Ticks follow the finger: dragging up moves them up and brings higher values (below) to the line.
    const y = MID + ((index * step - raw.value) / step) * RULER_PX_PER_STEP;
    const d = Math.min(ARC_R, Math.abs(y - MID));
    const bow = ARC_R - Math.sqrt(ARC_R * ARC_R - d * d);
    const x2 = W - EDGE - bow;
    return { y1: y, y2: y, x1: x2 - length, x2, strokeOpacity: y < 0 || y > H ? 0 : opacity };
  });
  return (
    <AnimatedLine
      animatedProps={animatedProps}
      stroke={color}
      strokeWidth={opacity > 0.9 ? 1.6 : 1}
    />
  );
}

function RulerLabel({
  index,
  step,
  raw,
  text,
  fontFamily,
  color,
}: {
  index: number;
  step: number;
  raw: SharedValue<number>;
  text: string;
  fontFamily: string;
  color: string;
}) {
  const animatedProps = useAnimatedProps(() => {
    'worklet';
    const y = MID + ((index * step - raw.value) / step) * RULER_PX_PER_STEP;
    const fade = Math.max(0, 1 - Math.abs(y - MID) / MID);
    const d = Math.min(ARC_R, Math.abs(y - MID));
    const bow = ARC_R - Math.sqrt(ARC_R * ARC_R - d * d);
    return { y: y + 4, x: W - EDGE - TICK_LEN.major - 6 - bow, fillOpacity: y < 0 || y > H ? 0 : 0.35 + 0.65 * fade * fade };
  });
  return (
    <AnimatedLabel
      animatedProps={animatedProps}
      fontFamily={fontFamily}
      fontSize={13}
      fontWeight="700"
      fill={color}
      textAnchor="end"
    >
      {text}
    </AnimatedLabel>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, userSelect: 'none' },
  readout: {
    position: 'absolute',
    left: 6,
    top: MID - 18,
    width: READOUT_W - 6,
    height: 36,
    borderWidth: 1.5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  // An eligible cell draws above its neighbours so the ruler is not covered by later rows.
  lifted: { zIndex: 20 },
  // The cell being dragged sits above its eligible neighbours (their values would cover the ruler).
  raised: { zIndex: 40, elevation: 40 },
  ruler: {
    position: 'absolute',
    width: W,
    height: H,
    top: '50%',
    left: '50%',
    marginTop: -H / 2,
    marginLeft: -W / 2,
    borderWidth: 1,
    overflow: 'hidden',
    elevation: 12,
    zIndex: 20,
  },
});
