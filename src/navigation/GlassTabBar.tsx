import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Tabs } from 'expo-router';
import { useDb } from '../db/DbProvider';
import { getSettings } from '../db/repos/settings';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from '../ui/Glass';
import { Metal } from '../ui/Metal';
import { LIQUID_EASE, LIQUID_MS } from '../ui/liquid';
import { Sheen } from '../ui/Sheen';
import { stretchFrame } from '../domain/liquid';
import { coverage, dragStretch, dropIndex, hoverIndex, rubberBand } from '../domain/tabDrag';
import { TabIcon, type TabIconName } from './TabIcon';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

export const TAB_BAR_HEIGHT = 64;
const BAR_PAD = 6;
const BAR_GAP = 12; // space between the bar and the bottom safe area
const MAX_WIDTH = 440; // keeps the bar phone-sized on a wide web window
const DRAG_SLOP_PX = 8;
/** How much the held pill grows. */
const LIFT_GROW = 0.16;
/** How much the glass lens magnifies the icon under it. */
const LENS_MAG = 0.18;
// Critically damped springs: heavy and never bouncing (DESIGN.md §5).
const FOLLOW = { stiffness: 900, damping: 60, mass: 1 };
const SETTLE = { stiffness: 420, damping: 41, mass: 1 };
const LIFT = { stiffness: 500, damping: 45, mass: 1 };

/** Bottom padding a tab screen needs so its last row can scroll clear of the floating bar. */
export function useTabBarSpace(): number {
  const insets = useSafeAreaInsets();
  return insets.bottom + BAR_GAP + TAB_BAR_HEIGHT + 16;
}

interface PillMotion {
  from: SharedValue<number>;
  fromWidth: SharedValue<number>;
  to: SharedValue<number>;
  progress: SharedValue<number>;
}

/** Drag state. While `dragging` is 1 (held, or settling after the drop) the pill follows `dragX`. */
interface PillDrag {
  dragging: SharedValue<number>;
  dragX: SharedValue<number>;
  speed: SharedValue<number>;
  lift: SharedValue<number>;
  grab: SharedValue<number>;
  hover: SharedValue<number>;
}

// Module-level so the React Compiler lint sees no shared-value writes inside the component.
function movePill({ from, fromWidth, to, progress }: PillMotion, target: number, slot: number, snap: boolean): void {
  if (snap) {
    from.value = target;
    fromWidth.value = slot;
    to.value = target;
    progress.value = 1;
    return;
  }
  // Start from the pill's current (possibly stretched) shape, so a tap mid-move continues
  // instead of jumping. After a drag the pill is already at `target`, so this stays still.
  const now = stretchFrame(from.value, to.value, slot, progress.value, fromWidth.value);
  from.value = now.left;
  fromWidth.value = now.width;
  to.value = target;
  progress.value = 0;
  progress.value = withTiming(1, { duration: LIQUID_MS, easing: LIQUID_EASE });
}

/** The pill's shape this frame: the drag position while held or settling, else the tap stretch. */
function pillFrame(m: PillMotion, d: PillDrag, slot: number) {
  'worklet';
  if (d.dragging.value === 1) {
    const s = dragStretch(d.speed.value);
    const width = slot * s.sx;
    return { left: d.dragX.value - (width - slot) / 2, width, scaleY: s.sy };
  }
  return stretchFrame(m.from.value, m.to.value, slot, m.progress.value, m.fromWidth.value);
}

/** JS-side callbacks the gesture calls. Updated after each render, so they see current props. */
interface JsSide {
  onHover(): void;
  onDrop(index: number): void;
  onDragStart(): void;
}

/**
 * Drag the pill along the bar. Touching the pill lifts it into a glass lens; dragging from
 * anywhere grabs it. Each tab crossed ticks; letting go settles on the nearest tab (a flick
 * carries on) and only then switches the page, as on iOS.
 */
function makePan(m: PillMotion, d: PillDrag, slot: number, count: number, js: () => JsSide) {
  const onHover = () => js().onHover();
  const onDrop = (i: number) => js().onDrop(i);
  const onDragStart = () => js().onDragStart();
  const max = slot * (count - 1);

  return Gesture.Pan()
    .activeOffsetX([-DRAG_SLOP_PX, DRAG_SLOP_PX])
    .onBegin((e) => {
      'worklet';
      const f = pillFrame(m, d, slot);
      const onPill = e.x >= f.left && e.x <= f.left + f.width;
      d.grab.value = onPill ? e.x - (f.left + (f.width - slot) / 2) : slot / 2;
      if (onPill) d.lift.value = withSpring(1, LIFT); // touching the pill lifts it at once
    })
    .onStart(() => {
      'worklet';
      const f = pillFrame(m, d, slot);
      d.dragX.value = f.left + (f.width - slot) / 2;
      d.speed.value = 0;
      d.hover.value = hoverIndex(d.dragX.value, slot, count);
      d.dragging.value = 1;
      d.lift.value = withSpring(1, LIFT);
      scheduleOnRN(onDragStart);
    })
    .onUpdate((e) => {
      'worklet';
      d.dragX.value = withSpring(rubberBand(e.x - d.grab.value, max), FOLLOW);
      d.speed.value = d.speed.value * 0.7 + e.velocityX * 0.3;
      const h = hoverIndex(d.dragX.value, slot, count);
      if (h !== d.hover.value) {
        d.hover.value = h;
        scheduleOnRN(onHover);
      }
    })
    .onEnd((e) => {
      'worklet';
      const i = dropIndex(rubberBand(e.x - d.grab.value, max), e.velocityX, slot, count);
      const target = i * slot;
      if (i !== d.hover.value) {
        d.hover.value = i;
        scheduleOnRN(onHover);
      }
      // The tap motion rests at the drop tab, so handing back to it after the settle is seamless.
      m.from.value = target;
      m.fromWidth.value = slot;
      m.to.value = target;
      m.progress.value = 1;
      d.speed.value = withTiming(0, { duration: LIQUID_MS, easing: LIQUID_EASE });
      d.dragX.value = withSpring(target, { ...SETTLE, velocity: e.velocityX }, (done) => {
        if (done) d.dragging.value = 0;
      });
      scheduleOnRN(onDrop, i);
    })
    .onFinalize(() => {
      'worklet';
      d.lift.value = withSpring(0, LIFT);
    });
}

/** Fires the haptic for a tab press. `enabled` is the user's haptics setting. */
function tabHaptic(alreadyFocused: boolean, enabled: boolean): void {
  // A selection tick on a real tab change; the focused tab stays silent.
  if (alreadyFocused || !enabled) return;
  Haptics.selectionAsync().catch(() => undefined);
}

export function GlassTabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const db = useDb();
  const insets = useSafeAreaInsets();
  const { color, font, radius, metal } = useTheme();
  const [pillHeight, setPillHeight] = useState(0);
  const [barWidth, setBarWidth] = useState(0);
  const count = state.routes.length;
  const slot = barWidth / count; // the measured row is already inside the bar's padding
  const showLabel = slot >= 84; // narrow phones: icon only, so labels never truncate

  // The pill stretches toward the focused slot (stretchFrame). First layout and a resized bar
  // snap it into place instead.
  const from = useSharedValue(0);
  const fromWidth = useSharedValue(0);
  const to = useSharedValue(0);
  const progress = useSharedValue(1);
  const motion = useMemo<PillMotion>(() => ({ from, fromWidth, to, progress }), [from, fromWidth, to, progress]);
  const dragging = useSharedValue(0);
  const dragX = useSharedValue(0);
  const speed = useSharedValue(0);
  const lift = useSharedValue(0);
  const grab = useSharedValue(0);
  const hover = useSharedValue(0);
  const drag = useMemo<PillDrag>(
    () => ({ dragging, dragX, speed, lift, grab, hover }),
    [dragging, dragX, speed, lift, grab, hover],
  );

  const lastSlot = useRef(0);
  useEffect(() => {
    const snap = slot === 0 || slot !== lastSlot.current;
    lastSlot.current = slot;
    movePill(motion, state.index * slot, slot, snap);
  }, [state.index, slot, motion]);

  const frame = useDerivedValue(() => pillFrame(motion, drag, slot));
  const center = useDerivedValue(() => frame.value.left + frame.value.width / 2);
  const pillStyle = useAnimatedStyle(() => {
    const f = frame.value;
    const grow = 1 + LIFT_GROW * lift.value;
    return {
      width: f.width,
      transform: [{ translateX: f.left }, { scaleX: grow }, { scaleY: f.scaleY * grow }],
    };
  });
  // The chrome is drawn once at the resting slot size and scaled to the pill's live width,
  // so the stretch never shows an undrawn strip (an SVG does not redraw per frame).
  // Held, it fades out and the glass lens shows through.
  const chromeStyle = useAnimatedStyle(() => {
    const f = frame.value;
    return {
      opacity: 1 - lift.value,
      transform: [{ translateX: (f.width - slot) / 2 }, { scaleX: f.width / slot }],
    };
  });
  const lensStyle = useAnimatedStyle(() => ({ opacity: lift.value }));

  // The gesture reaches current props through this ref. It runs on the JS thread from the
  // gesture, never during render, so the ref is safe. The compiler lint cannot see that.
  const dragged = useRef(false);
  const jsRef = useRef<JsSide>({ onHover: () => undefined, onDrop: () => undefined, onDragStart: () => undefined });
  useEffect(() => {
    jsRef.current = {
      onDragStart: () => {
        dragged.current = true;
      },
      onHover: () => {
        if (getSettings(db).haptics) Haptics.selectionAsync().catch(() => undefined);
      },
      onDrop: (i) => {
        const route = state.routes[i];
        if (!route || i === state.index) return;
        const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (!event.defaultPrevented) navigateToTab(route.key);
      },
    };
  });
  const readJs = useCallback(() => jsRef.current, []);
  // eslint-disable-next-line react-hooks/refs
  const pan = useMemo(() => makePan(motion, drag, slot, count, readJs), [motion, drag, slot, count, readJs]);

  const onLayout = (e: LayoutChangeEvent) => setBarWidth(e.nativeEvent.layout.width);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + BAR_GAP }]}>
      <Glass style={[styles.bar, { borderRadius: radius.pill }]}>
        <GestureDetector gesture={pan}>
          <View style={styles.row} onLayout={onLayout} accessibilityRole="tablist">
            {slot > 0 ? (
              <Animated.View
                pointerEvents="none"
                style={[styles.pill, { borderRadius: radius.pill }, pillStyle]}
                onLayout={(e: LayoutChangeEvent) => setPillHeight(e.nativeEvent.layout.height)}
              >
                <Animated.View style={[styles.chrome, { width: slot, backgroundColor: metal.body[2] }, chromeStyle]}>
                  <Metal height={pillHeight} />
                </Animated.View>
                <Animated.View
                  style={[
                    StyleSheet.absoluteFill,
                    styles.lens,
                    { borderRadius: radius.pill, backgroundColor: color.glassFill, borderColor: color.lineStrong },
                    lensStyle,
                  ]}
                />
                <Sheen trigger={state.index} />
              </Animated.View>
            ) : null}

            {state.routes.map((route, index) => {
              const focused = index === state.index;
              const { options } = descriptors[route.key];
              const label = options.title ?? route.name;

              const onPress = () => {
                if (dragged.current) return; // the drag already chose the tab
                tabHaptic(focused, getSettings(db).haptics);
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              };

              return (
                <Pressable
                  key={route.key}
                  testID={`tab-${route.name}`}
                  accessibilityRole="tab"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: focused }}
                  onPressIn={() => {
                    dragged.current = false;
                  }}
                  onPress={onPress}
                  onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
                  style={({ pressed }) => [styles.item, { transform: [{ scale: pressed ? 0.92 : 1 }] }]}
                >
                  <TabGlyph
                    name={iconFor(route.name)}
                    label={focused && showLabel ? label.toUpperCase() : null}
                    itemCenter={(index + 0.5) * slot}
                    slot={slot}
                    center={center}
                    lift={lift}
                    ink={metal.ink}
                    dim={color.textDim}
                    font={font.mono}
                  />
                </Pressable>
              );
            })}
          </View>
        </GestureDetector>
      </Glass>
    </View>
  );
}

interface GlyphProps {
  name: TabIconName;
  label: string | null;
  itemCenter: number;
  slot: number;
  center: SharedValue<number>;
  lift: SharedValue<number>;
  ink: string;
  dim: string;
  font: string;
}

/**
 * Icon and label, drawn twice: dim, and in dark ink where the metal pill covers it, so the ink
 * follows the pill at any position. Under the held glass lens the ink fades and the icon magnifies.
 */
function TabGlyph({ name, label, itemCenter, slot, center, lift, ink, dim, font }: GlyphProps) {
  const magStyle = useAnimatedStyle(() => {
    const c = coverage(center.value, itemCenter, slot);
    return { transform: [{ scale: 1 + LENS_MAG * lift.value * c }] };
  });
  const inkStyle = useAnimatedStyle(() => ({ opacity: (1 - lift.value) * coverage(center.value, itemCenter, slot) }));
  const content = (c: string) => (
    <>
      <TabIcon name={name} color={c} />
      {label ? (
        <Animated.View entering={FadeIn.duration(180)}>
          <Text style={[styles.label, { color: c, fontFamily: font }]} numberOfLines={1}>
            {label}
          </Text>
        </Animated.View>
      ) : null}
    </>
  );
  return (
    <Animated.View style={[styles.glyph, magStyle]}>
      {content(dim)}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glyph, inkStyle]}>
        {content(ink)}
      </Animated.View>
    </Animated.View>
  );
}

function iconFor(routeName: string): TabIconName {
  if (routeName === 'history' || routeName === 'progress' || routeName === 'coach' || routeName === 'settings') return routeName;
  return 'train';
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  bar: { width: '100%', maxWidth: MAX_WIDTH, height: TAB_BAR_HEIGHT, padding: BAR_PAD },
  row: { flex: 1, flexDirection: 'row' },
  pill: { position: 'absolute', top: 0, bottom: 0, left: 0, overflow: 'hidden' },
  chrome: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  lens: { borderWidth: 1 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  glyph: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  label: { fontSize: 10.5, letterSpacing: 0.8 },
});
