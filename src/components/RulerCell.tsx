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

const RULER_WIDTH = 128;
const RULER_HEIGHT = 212;
const RULER_CENTER_Y = RULER_HEIGHT / 2;
/** Ticks are drawn this many steps either side of the value; the rest is clipped by the ruler. */
const VISIBLE_STEPS = 30;
/** Re-centre the tick window after the drag moves this many steps. */
const RECENTRE_STEPS = 10;
const TICK_LENGTH = { major: 22, mid: 14, minor: 8 };
const EDGE_PADDING = 10;
/** Radius of the arc the ticks sit on: the ruler bows out at the red line. */
const ARC_RADIUS = 150;
/** Left part of the ruler reserved for the live value readout. */
const READOUT_WIDTH = 58;
const SNAP_DURATION_MS = 140;
const HAPTIC_MIN_GAP_MS = 16;
const MIN_REVEAL_SCALE = 0.25;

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
  format(value: number): string;
  /** Final snapped display value, once per drag, when it differs from `value`. */
  onCommit(value: number): void;
}

interface LatestPropsRef {
  haptics: boolean;
  onCommit(value: number): void;
  startValue: number;
  lastHapticAt: number;
}

function isMultiple(value: number, stepUnit: number): boolean {
  const quotient = value / stepUnit;
  return Math.abs(quotient - Math.round(quotient)) < 1e-6;
}

function getTickAppearance(value: number, inRange: boolean, scale: DialScale): { length: number; opacity: number } {
  if (isMultiple(value, scale.major)) {
    return { length: TICK_LENGTH.major, opacity: inRange ? 0.95 : 0 };
  }
  if (isMultiple(value, scale.mid)) {
    return { length: TICK_LENGTH.mid, opacity: inRange ? 0.6 : 0 };
  }
  return { length: TICK_LENGTH.minor, opacity: inRange ? 0.3 : 0 };
}

function getTickGeometry(index: number, step: number, rawValue: number) {
  'worklet';
  // Ticks follow the finger: dragging up moves them up and brings higher values (below) to the line.
  const y = RULER_CENTER_Y + ((index * step - rawValue) / step) * RULER_PX_PER_STEP;
  const distanceFromCenter = Math.min(ARC_RADIUS, Math.abs(y - RULER_CENTER_Y));
  const arcInset = ARC_RADIUS - Math.sqrt(ARC_RADIUS * ARC_RADIUS - distanceFromCenter * distanceFromCenter);
  return { y, arcInset };
}

/**
 * A set-row cell with a pop-out ruler: a vertical drag on it (up = more) opens a small ruler over the
 * row, ticks slide under the red line, and on release the ruler tucks back and the value is committed.
 */
export function RulerCell({ children, style, enabled, value, scale, haptics, format, onCommit }: RulerCellProps) {
  const rawValue = useSharedValue(value);
  const lastSnappedValue = useSharedValue(value);
  const isDragging = useSharedValue(false);
  const openProgress = useSharedValue(0);
  const previousTranslationY = useSharedValue(0);

  const latestPropsRef = useRef<LatestPropsRef>({ haptics, onCommit, startValue: value, lastHapticAt: 0 });
  useEffect(() => {
    latestPropsRef.current.haptics = haptics;
    latestPropsRef.current.onCommit = onCommit;
    latestPropsRef.current.startValue = value;
  });

  // Runs on the JS thread from the gesture, never during render, so reading the ref is safe.
  // The snapped value under the line while dragging, shown large beside it. Null at rest.
  const [liveValue, setLiveValue] = useState<number | null>(null);
  const handleTickChange = useCallback(
    (previousValue: number, nextValue: number) => {
      setLiveValue(nextValue);
      const latest = latestPropsRef.current;
      if (!latest.haptics || ticksBetween(previousValue, nextValue, scale) === 0) return;

      const now = Date.now();
      if (now - latest.lastHapticAt < HAPTIC_MIN_GAP_MS) return;

      latest.lastHapticAt = now;
      Haptics.selectionAsync().catch(() => undefined);
    },
    [scale],
  );

  const [isOpen, setIsOpen] = useState(false);
  const handleDragStart = useCallback(() => setIsOpen(true), []);
  const handleDragEnd = useCallback((finalValue: number) => {
    setIsOpen(false);
    setLiveValue(null);
    const latest = latestPropsRef.current;
    if (Math.abs(finalValue - latest.startValue) > 1e-9) {
      latest.onCommit(finalValue);
    }
  }, []);

  const rulerState = useMemo<RulerState>(
    () => ({ rawValue, lastSnappedValue, isDragging, openProgress, previousTranslationY }),
    [rawValue, lastSnappedValue, isDragging, openProgress, previousTranslationY],
  );
  // The callbacks read the latest props through a ref, on the JS thread from the gesture, never during
  // render. The compiler lint cannot see that.
  const panGesture = useMemo(
    // eslint-disable-next-line react-hooks/refs
    () => buildPanGesture(enabled, scale, rulerState, handleDragStart, handleTickChange, handleDragEnd),
    [enabled, scale, rulerState, handleDragStart, handleTickChange, handleDragEnd],
  );

  // Follows the stored value between drags (a dial edit, a toggle). Skipped while dragging.
  useEffect(() => {
    runOnUI(syncValue)(rawValue, lastSnappedValue, isDragging, value);
  }, [rawValue, lastSnappedValue, isDragging, value]);

  return (
    <View style={[style, enabled ? styles.lifted : null, isOpen ? styles.raised : null]}>
      <GestureDetector gesture={panGesture}>
        <View collapsable={false} style={styles.fill}>
          {children}
        </View>
      </GestureDetector>
      {enabled ? (
        <Ruler
          rawValue={rawValue}
          openProgress={openProgress}
          value={value}
          liveValue={liveValue ?? value}
          scale={scale}
          format={format}
        />
      ) : null}
    </View>
  );
}

interface RulerState {
  rawValue: SharedValue<number>;
  lastSnappedValue: SharedValue<number>;
  isDragging: SharedValue<boolean>;
  openProgress: SharedValue<number>;
  /** Pan translationY at the previous update, to get the per-event delta. */
  previousTranslationY: SharedValue<number>;
}

/** Pan gesture on the UI thread. Everything it calls is a worklet; JS work goes through scheduleOnRN. */
function buildPanGesture(
  enabled: boolean,
  scale: DialScale,
  { rawValue, lastSnappedValue, isDragging, openProgress, previousTranslationY }: RulerState,
  onDragStart: () => void,
  onTickChange: (previousValue: number, nextValue: number) => void,
  onDragEnd: (finalValue: number) => void,
) {
  return Gesture.Pan()
    .enabled(enabled)
    .activeOffsetY([-6, 6])
    .failOffsetX([-12, 12])
    .onStart((event) => {
      'worklet';
      isDragging.value = true;
      scheduleOnRN(onDragStart);
      previousTranslationY.value = event.translationY;
      openProgress.value = withTiming(1, { duration: LIQUID_MS, easing: LIQUID_EASE });
    })
    .onUpdate((event) => {
      'worklet';
      const deltaY = event.translationY - previousTranslationY.value;
      previousTranslationY.value = event.translationY;
      rawValue.value = rulerAdvance(rawValue.value, deltaY, event.velocityY, scale);
      const nextValue = snap(rawValue.value, scale);
      if (nextValue === lastSnappedValue.value) return;

      const previousValue = lastSnappedValue.value;
      lastSnappedValue.value = nextValue;
      scheduleOnRN(onTickChange, previousValue, nextValue);
    })
    .onEnd(() => {
      'worklet';
      const finalValue = snap(rawValue.value, scale);
      rawValue.value = withTiming(finalValue, { duration: SNAP_DURATION_MS, easing: Easing.out(Easing.ease) });
      lastSnappedValue.value = finalValue;
      openProgress.value = withTiming(0, { duration: LIQUID_MS, easing: LIQUID_EASE });
      scheduleOnRN(onDragEnd, finalValue);
    })
    .onFinalize(() => {
      'worklet';
      isDragging.value = false;
    });
}

function syncValue(
  rawValue: SharedValue<number>,
  lastSnappedValue: SharedValue<number>,
  isDragging: SharedValue<boolean>,
  value: number,
) {
  'worklet';
  if (isDragging.value) return;
  lastSnappedValue.value = value;
  rawValue.value = value;
}

interface RulerProps {
  /** Value shown in the readout beside the line. */
  liveValue: number;
  rawValue: SharedValue<number>;
  openProgress: SharedValue<number>;
  value: number;
  scale: DialScale;
  format(value: number): string;
}

/** The ruler body. Always mounted for an eligible cell; only its opacity and scale animate. */
function Ruler({ rawValue, openProgress, value, liveValue, scale, format }: RulerProps) {
  const { color, font, radius } = useTheme();
  // The tick window is re-centred on the drag every RECENTRE_STEPS, so ticks never run out mid-drag.
  // rawValue follows `value` between drags, so this also re-centres after outside edits.
  const [centerValue, setCenterValue] = useState(value);
  const centerShared = useSharedValue(value);
  useAnimatedReaction(
    () => rawValue.value,
    (currentRawValue) => {
      if (Math.abs(currentRawValue - centerShared.value) >= RECENTRE_STEPS * scale.step) {
        centerShared.value = currentRawValue;
        scheduleOnRN(setCenterValue, currentRawValue);
      }
    },
  );
  const animatedRulerStyle = useAnimatedStyle(() => ({
    opacity: openProgress.value,
    transform: [{ scaleY: MIN_REVEAL_SCALE + (1 - MIN_REVEAL_SCALE) * openProgress.value }],
  }));

  // A fixed pool of tick slots keyed by grid index modulo the pool size, so slots are re-indexed
  // rather than unmounted. Labels are keyed by value (Android SVG text does not repaint otherwise).
  const centerIndex = Math.round(centerValue / scale.step);
  const poolSize = VISIBLE_STEPS * 2 + 1;
  const slots: { index: number; value: number; inRange: boolean }[] = [];
  for (let i = centerIndex - VISIBLE_STEPS; i <= centerIndex + VISIBLE_STEPS; i++) {
    const slotValue = Number((i * scale.step).toFixed(scale.decimals));
    slots.push({
      index: i,
      value: slotValue,
      inRange: slotValue >= scale.min - 1e-9 && slotValue <= scale.max + 1e-9,
    });
  }
  const getSlotKey = (index: number) => ((index % poolSize) + poolSize) % poolSize;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.ruler,
        { backgroundColor: color.bg, borderColor: color.glassBorder, borderRadius: radius.lg },
        animatedRulerStyle,
      ]}
    >
      <Svg width={RULER_WIDTH} height={RULER_HEIGHT}>
        {slots.map(({ index, value: slotValue, inRange }) => {
          const { length, opacity } = getTickAppearance(slotValue, inRange, scale);
          return (
            <RulerTick
              key={`t${getSlotKey(index)}`}
              index={index}
              step={scale.step}
              rawValue={rawValue}
              length={length}
              opacity={opacity}
              color={color.text}
            />
          );
        })}
        {slots
          .filter(({ value: slotValue, inRange }) => inRange && isMultiple(slotValue, scale.major))
          .map(({ index, value: slotValue }) => (
            <RulerLabel
              key={`l${index}`}
              index={index}
              step={scale.step}
              rawValue={rawValue}
              text={format(slotValue)}
              fontFamily={font.mono}
              color={color.text}
            />
          ))}
        <Line x1={READOUT_WIDTH} y1={RULER_CENTER_Y} x2={RULER_WIDTH} y2={RULER_CENTER_Y} stroke={color.signal} strokeWidth={2} />
      </Svg>
      <View style={[styles.readout, { borderColor: color.signal, backgroundColor: color.bg }]}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: font.displayHeavy, fontSize: 22, color: color.text }}>
          {format(liveValue)}
        </Text>
      </View>
    </Animated.View>
  );
}

function RulerTick({
  index,
  step,
  rawValue,
  length,
  opacity,
  color,
}: {
  index: number;
  step: number;
  rawValue: SharedValue<number>;
  length: number;
  opacity: number;
  color: string;
}) {
  const animatedProps = useAnimatedProps(() => {
    'worklet';
    const { y, arcInset } = getTickGeometry(index, step, rawValue.value);
    const tickRightX = RULER_WIDTH - EDGE_PADDING - arcInset;
    return {
      y1: y,
      y2: y,
      x1: tickRightX - length,
      x2: tickRightX,
      strokeOpacity: y < 0 || y > RULER_HEIGHT ? 0 : opacity,
    };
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
  rawValue,
  text,
  fontFamily,
  color,
}: {
  index: number;
  step: number;
  rawValue: SharedValue<number>;
  text: string;
  fontFamily: string;
  color: string;
}) {
  const animatedProps = useAnimatedProps(() => {
    'worklet';
    const { y, arcInset } = getTickGeometry(index, step, rawValue.value);
    const fadeRatio = Math.max(0, 1 - Math.abs(y - RULER_CENTER_Y) / RULER_CENTER_Y);
    return {
      y: y + 4,
      x: RULER_WIDTH - EDGE_PADDING - TICK_LENGTH.major - 6 - arcInset,
      fillOpacity: y < 0 || y > RULER_HEIGHT ? 0 : 0.35 + 0.65 * fadeRatio * fadeRatio,
    };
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
    top: RULER_CENTER_Y - 18,
    width: READOUT_WIDTH - 6,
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
    width: RULER_WIDTH,
    height: RULER_HEIGHT,
    top: '50%',
    left: '50%',
    marginTop: -RULER_HEIGHT / 2,
    marginLeft: -RULER_WIDTH / 2,
    borderWidth: 1,
    overflow: 'hidden',
    elevation: 12,
    zIndex: 20,
  },
});
