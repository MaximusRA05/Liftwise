import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import {
  createAnimatedComponent,
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Defs, Line, LinearGradient, Path, Polygon, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { runOnUI, scheduleOnRN } from 'react-native-worklets';
import { snap, ticksBetween, valueFromDrag, type DialScale } from '../domain/dialScale';
import { useTheme } from '../theme/ThemeProvider';
import { ChromeText } from '../ui/ChromeText';
import { useSvgId } from '../ui/useSvgId';

/** Arc radius in px. The arc's top sits at CENTER_Y - RADIUS, so the centre is below the view. */
const RADIUS = 300;
const CENTER_Y = 330;
const SVG_HEIGHT = 200;
/** Drag distance that moves one step. Arc length per step equals this at the top of the arc. */
const PX_PER_STEP = 14;
/** Ticks are rendered this many steps either side of the value. Ticks past the edges are clipped. */
const VISIBLE_STEPS = 40;
const TICK_LEN = { major: 26, mid: 17, minor: 9 };
const LABEL_INSET = 40;
const SNAP_MS = 180;
const HAPTIC_MIN_GAP_MS = 16;
const DRAG_SLOP_PX = 6;

const AnimatedLine = createAnimatedComponent(Line);
const AnimatedLabel = createAnimatedComponent(SvgText);

export interface DialProps {
  /** Current value in DISPLAY units (lb, mi, km, seconds, plain numbers). */
  value: number;
  scale: DialScale;
  /** Called with a display-unit value. The caller converts to storage units. */
  onChange(v: number): void;
  haptics: boolean;
  testID?: string;
  /** Readout and tick label text. Defaults to the scale's decimals. */
  format?(v: number): string;
  /** Keyboard fallback parser. Returns a display-unit value, or null when the text is not a number. */
  parse?(text: string): number | null;
}

const defaultParse = (text: string): number | null => {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() === '' || !Number.isFinite(n) ? null : n;
};

/** UI-thread state for the dial. `raw` is the continuous position in display units. */
interface DragState {
  raw: SharedValue<number>;
  startValue: SharedValue<number>;
  lastSnap: SharedValue<number>;
  dragging: SharedValue<boolean>;
}

/** JS-side state the emit callback reads. Updated after each render, so it always sees current props. */
interface JsSide {
  onChange(v: number): void;
  haptics: boolean;
  lastHaptic: number;
}

/** JS half of a drag: haptics for the ticks crossed, then onChange. Called once per snapped change. */
function makeEmit(scale: DialScale, readJs: () => JsSide): (prev: number, next: number) => void {
  return (prev, next) => {
    const js = readJs();
    if (js.haptics && ticksBetween(prev, next, scale) > 0) {
      const now = Date.now();
      if (now - js.lastHaptic >= HAPTIC_MIN_GAP_MS) {
        js.lastHaptic = now;
        Haptics.selectionAsync().catch(() => undefined);
      }
    }
    js.onChange(next);
  };
}

/** Pan gesture. Runs on the UI thread. It reports a snapped change only when the snapped value moves. */
function makePan(scale: DialScale, drag: DragState, emit: (prev: number, next: number) => void) {
  const { raw, startValue, lastSnap, dragging } = drag;
  const clampRaw = (v: number) => {
    'worklet';
    return Math.min(scale.max, Math.max(scale.min, v));
  };

  return Gesture.Pan()
    .activeOffsetX([-DRAG_SLOP_PX, DRAG_SLOP_PX])
    .onStart(() => {
      'worklet';
      dragging.value = true;
      startValue.value = lastSnap.value;
    })
    .onUpdate((e) => {
      'worklet';
      raw.value = clampRaw(startValue.value - (e.translationX / PX_PER_STEP) * scale.step);
      const next = valueFromDrag(startValue.value, e.translationX, PX_PER_STEP, scale);
      if (next !== lastSnap.value) {
        const prev = lastSnap.value;
        lastSnap.value = next;
        scheduleOnRN(emit, prev, next);
      }
    })
    .onEnd((e) => {
      'worklet';
      const end = valueFromDrag(startValue.value, e.translationX, PX_PER_STEP, scale);
      raw.value = withTiming(end, { duration: SNAP_MS, easing: Easing.out(Easing.ease) });
      if (end !== lastSnap.value) {
        const prev = lastSnap.value;
        lastSnap.value = end;
        scheduleOnRN(emit, prev, end);
      }
    })
    .onFinalize(() => {
      'worklet';
      dragging.value = false;
    });
}

/** Moves the ticks to `value` on the UI thread. Skipped while a drag owns them. */
function followValue(drag: DragState, value: number) {
  'worklet';
  if (drag.dragging.value) return;
  drag.lastSnap.value = value;
  drag.raw.value = withTiming(value, { duration: SNAP_MS, easing: Easing.out(Easing.ease) });
}

/** The radial dial. Drag sideways to change the value under the fixed red needle. */
export function Dial({ value, scale, onChange, haptics, testID, format, parse = defaultParse }: DialProps) {
  const { color, font } = useTheme();
  const gradFadeL = useSvgId('fadeL');
  const gradFadeR = useSvgId('fadeR');
  const { width: screenWidth } = useWindowDimensions();
  const [layoutWidth, setLayoutWidth] = useState<number | null>(null);
  const width = layoutWidth ?? screenWidth;
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(false);
  const [draft, setDraft] = useState('');

  const formatValue = (v: number) => (format ? format(v) : v.toFixed(scale.decimals));
  const readout = formatValue(value);

  const raw = useSharedValue(value);
  const startValue = useSharedValue(value);
  const lastSnap = useSharedValue(value);
  const dragging = useSharedValue(false);
  const drag = useMemo<DragState>(
    () => ({ raw, startValue, lastSnap, dragging }),
    [raw, startValue, lastSnap, dragging],
  );

  const jsRef = useRef<JsSide>({ onChange, haptics, lastHaptic: 0 });
  useEffect(() => {
    jsRef.current.onChange = onChange;
    jsRef.current.haptics = haptics;
  });

  // The emit callback reads the latest props through this ref. It runs on the JS thread from the
  // gesture, never during render, so the ref is safe. The compiler lint cannot see that.
  const readJs = useCallback(() => jsRef.current, []);
  // eslint-disable-next-line react-hooks/refs
  const emit = useMemo(() => makeEmit(scale, readJs), [scale, readJs]);
  const pan = useMemo(() => makePan(scale, drag, emit), [scale, drag, emit]);

  // Follows external changes (keyboard, accessibility). The UI-side check skips it during a drag.
  useEffect(() => {
    runOnUI(followValue)(drag, value);
  }, [drag, value]);

  const openKeyboard = () => {
    setDraft(readout);
    editingRef.current = true;
    setEditing(true);
  };

  // Submit and blur can both fire for one edit, so only the first one commits.
  const commit = () => {
    if (!editingRef.current) return;
    editingRef.current = false;
    setEditing(false);
    const parsed = parse(draft);
    if (parsed === null) return;
    onChange(Math.min(scale.max, Math.max(scale.min, parsed)));
  };

  const onAccessibilityAction = (event: { nativeEvent: { actionName?: string } }) => {
    const name = event.nativeEvent.actionName;
    const delta = name === 'increment' ? scale.step : name === 'decrement' ? -scale.step : 0;
    if (delta === 0) return;
    const next = snap(value + delta, scale);
    if (next !== value) onChange(next);
  };

  // Ticks are drawn for a window of grid indices around the committed value.
  const centre = Math.round(value / scale.step);
  const indices: number[] = [];
  for (let i = centre - VISIBLE_STEPS; i <= centre + VISIBLE_STEPS; i++) {
    const v = i * scale.step;
    if (v < scale.min - 1e-9 || v > scale.max + 1e-9) continue;
    indices.push(i);
  }

  const cx = width / 2;
  const fadeWidth = width * 0.22;

  return (
    <View
      testID={testID}
      accessibilityRole="adjustable"
      accessibilityLabel="Value"
      accessibilityValue={{ text: readout }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={onAccessibilityAction}
    >
      {editing ? (
        <TextInput
          testID="dial-input"
          value={draft}
          onChangeText={setDraft}
          keyboardType="decimal-pad"
          autoFocus
          onSubmitEditing={commit}
          onBlur={commit}
          style={[styles.input, { fontFamily: font.displayHeavy, color: color.text }]}
        />
      ) : (
        <Pressable
          testID="dial-readout"
          accessibilityRole="button"
          accessibilityLabel="Edit value"
          onPress={openKeyboard}
          style={styles.readout}
        >
          <ChromeText size={56}>{readout}</ChromeText>
        </Pressable>
      )}

      <GestureDetector gesture={pan}>
        <View style={styles.dial} onLayout={(e) => setLayoutWidth(e.nativeEvent.layout.width)}>
          <Svg width={width} height={SVG_HEIGHT}>
            <Defs>
              <LinearGradient id={gradFadeL} x1="0" y1="0" x2="1" y2="0">
                <Stop offset={0} stopColor={color.bg} stopOpacity={1} />
                <Stop offset={1} stopColor={color.bg} stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id={gradFadeR} x1="0" y1="0" x2="1" y2="0">
                <Stop offset={0} stopColor={color.bg} stopOpacity={0} />
                <Stop offset={1} stopColor={color.bg} stopOpacity={1} />
              </LinearGradient>
            </Defs>

            {indices.map((i) => {
              const v = Number((i * scale.step).toFixed(scale.decimals));
              const major = isMultiple(v, scale.major);
              const mid = isMultiple(v, scale.mid);
              const length = major ? TICK_LEN.major : mid ? TICK_LEN.mid : TICK_LEN.minor;
              const opacity = major ? 0.95 : mid ? 0.6 : 0.3;
              return (
                <TickMark
                  key={`t${i}`}
                  index={i}
                  step={scale.step}
                  cx={cx}
                  length={length}
                  opacity={opacity}
                  raw={raw}
                  color={color.text}
                />
              );
            })}

            {indices
              .filter((i) => isMultiple(Number((i * scale.step).toFixed(scale.decimals)), scale.labelEvery))
              .map((i) => (
                <TickLabel
                  key={`l${i}`}
                  index={i}
                  step={scale.step}
                  cx={cx}
                  raw={raw}
                  text={formatValue(Number((i * scale.step).toFixed(scale.decimals)))}
                  fontFamily={font.mono}
                  color={color.text}
                />
              ))}

            <Rect x={0} y={0} width={fadeWidth} height={SVG_HEIGHT} fill={`url(#${gradFadeL})`} />
            <Rect x={width - fadeWidth} y={0} width={fadeWidth} height={SVG_HEIGHT} fill={`url(#${gradFadeR})`} />

            <Path
              d={`M 0 16 L 0 0 L 16 0 M ${width - 16} 0 L ${width} 0 L ${width} 16 M 0 ${SVG_HEIGHT - 16} L 0 ${SVG_HEIGHT} L 16 ${SVG_HEIGHT} M ${width - 16} ${SVG_HEIGHT} L ${width} ${SVG_HEIGHT} L ${width} ${SVG_HEIGHT - 16}`}
              stroke={color.accent}
              strokeOpacity={0.4}
              strokeWidth={1.5}
              fill="none"
            />

            <Polygon points={`${cx - 6},0 ${cx + 6},0 ${cx},12`} fill={color.signal} />
            <Line x1={cx} y1={12} x2={cx} y2={CENTER_Y - RADIUS + 40} stroke={color.signal} strokeWidth={1.5} />
          </Svg>
        </View>
      </GestureDetector>
    </View>
  );
}

function isMultiple(v: number, unit: number): boolean {
  const q = v / unit;
  return Math.abs(q - Math.round(q)) < 1e-6;
}

interface TickProps {
  index: number;
  step: number;
  cx: number;
  length: number;
  opacity: number;
  raw: SharedValue<number>;
  color: string;
}

/** One tick on the arc. Its angle follows `raw` on the UI thread, so dragging needs no React renders. */
function TickMark({ index, step, cx, length, opacity, raw, color }: TickProps) {
  const animatedProps = useAnimatedProps(() => {
    'worklet';
    const angle = ((index * step - raw.value) / step) * (PX_PER_STEP / RADIUS);
    const s = Math.sin(angle);
    const c = Math.cos(angle);
    return {
      x1: cx + RADIUS * s,
      y1: CENTER_Y - RADIUS * c,
      x2: cx + (RADIUS - length) * s,
      y2: CENTER_Y - (RADIUS - length) * c,
    };
  });
  return (
    <AnimatedLine
      animatedProps={animatedProps}
      stroke={color}
      strokeOpacity={opacity}
      strokeWidth={opacity > 0.9 ? 1.6 : 1}
    />
  );
}

interface LabelProps {
  index: number;
  step: number;
  cx: number;
  raw: SharedValue<number>;
  text: string;
  fontFamily: string;
  color: string;
}

function TickLabel({ index, step, cx, raw, text, fontFamily, color }: LabelProps) {
  const animatedProps = useAnimatedProps(() => {
    'worklet';
    const angle = ((index * step - raw.value) / step) * (PX_PER_STEP / RADIUS);
    const r = RADIUS - LABEL_INSET;
    return {
      x: cx + r * Math.sin(angle),
      y: CENTER_Y - r * Math.cos(angle),
    };
  });
  return (
    <AnimatedLabel
      animatedProps={animatedProps}
      fontFamily={fontFamily}
      fontSize={9}
      fill={color}
      fillOpacity={0.5}
      textAnchor="middle"
    >
      {text}
    </AnimatedLabel>
  );
}

const styles = StyleSheet.create({
  readout: {
    alignSelf: 'flex-start',
  },
  input: {
    fontSize: 44,
    paddingVertical: 0,
    minWidth: 140,
  },
  dial: {
    height: SVG_HEIGHT,
    overflow: 'hidden',
  },
});
