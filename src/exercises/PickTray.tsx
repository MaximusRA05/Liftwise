import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type AccessibilityActionEvent, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector, ScrollView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  FadeOut,
  interpolateColor,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { move, rowWidth, shortName, slotLefts, targetIndex } from '../domain/pickOrder';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from '../ui/Glass';
import { Metal } from '../ui/Metal';
import { GlossButton } from '../ui/GlossButton';
import { Mono } from '../ui/Mono';
import { chipIn } from './motion';

export interface PickItem {
  id: string;
  name: string;
}

const GAP = 8;
const CHIP_H = 32;
const LONG_PRESS_MS = 200;
const LIFT_SCALE = 1.06;
const PRESS_SCALE = 0.96;
/** DESIGN.md §5 moving-indicator spring, clamped so nothing overshoots its slot. */
const SPRING = { damping: 18, stiffness: 220, mass: 0.8, overshootClamping: true };
const SNAP = { duration: 160, easing: Easing.out(Easing.cubic) };
const FAST = { duration: 100 };
/** How far below its resting place the hidden bar sits. More than the bar's height plus its gap. */
const HIDDEN_Y = 240;
const MAX_WIDTH = 440;

/** Bottom padding a list needs so its last row clears the visible pick bar. */
export const PICK_BAR_SPACE = 150;

/** Shared drag state for the chips of one tray. */
interface TrayState {
  /** Chip ids in display order. During a drag it already shows the slot the dragged chip would drop in. */
  order: SharedValue<string[]>;
  /** The order when the current drag started. */
  startOrder: SharedValue<string[]>;
  widths: SharedValue<Record<string, number>>;
  lefts: SharedValue<Record<string, number>>;
  dragId: SharedValue<string | null>;
}

/** JS-side callbacks the gesture worklets schedule. Stable for the tray's lifetime. */
interface TrayCallbacks {
  lift(): void;
  slot(): void;
  drop(from: number, to: number): void;
  remove(id: string): void;
}

export interface PickBarProps {
  /** Picks in tray order. */
  items: PickItem[];
  onRemove: (id: string) => void;
  onMove: (from: number, to: number) => void;
  onAdd: () => void;
  /** The user's haptics setting. */
  haptics: boolean;
  bottomInset: number;
}

/**
 * The floating bar of pick mode: the numbered tray of picks and the `ADD N` button. Hidden with no
 * picks; it springs up with the first. Tap a chip to remove it; long-press and drag to reorder.
 */
export function PickBar({ items, onRemove, onMove, onAdd, haptics, bottomInset }: PickBarProps) {
  const { color, radius } = useTheme();
  const shown = items.length > 0;
  const y = useSharedValue(shown ? 0 : HIDDEN_Y);
  useEffect(() => {
    y.value = withSpring(shown ? 0 : HIDDEN_Y, SPRING);
  }, [shown, y]);
  const barStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: bottomInset + 12 }]}>
      <Animated.View
        testID="pick-bar"
        pointerEvents={shown ? 'auto' : 'none'}
        accessibilityElementsHidden={!shown}
        importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
        style={[styles.barWrap, barStyle]}
      >
        <Glass style={[styles.bar, { backgroundColor: color.sheet, borderRadius: radius.lg }]}>
          <PickTray items={items} onRemove={onRemove} onMove={onMove} haptics={haptics} />
          <View style={styles.addRow}>
            <Mono style={[styles.hint, { color: color.textDim }]}>ORDER = TAP ORDER</Mono>
            <GlossButton
              label={`Add ${items.length}`}
              onPress={onAdd}
              disabled={items.length === 0}
              testID="exercises-confirm"
            />
          </View>
        </Glass>
      </Animated.View>
    </View>
  );
}

/** The horizontal row of pick chips. Chips are absolutely placed so a reorder never jumps the layout. */
export function PickTray({
  items,
  onRemove,
  onMove,
  haptics,
}: {
  items: PickItem[];
  onRemove: (id: string) => void;
  onMove: (from: number, to: number) => void;
  haptics: boolean;
}) {
  const idsKey = items.map((i) => i.id).join('\n');
  const ids = useMemo(() => (idsKey ? idsKey.split('\n') : []), [idsKey]);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [viewport, setViewport] = useState(0);

  const order = useSharedValue<string[]>(ids);
  const startOrder = useSharedValue<string[]>([]);
  const widthsSv = useSharedValue<Record<string, number>>({});
  const dragId = useSharedValue<string | null>(null);
  useEffect(() => {
    order.value = ids;
  }, [ids, order]);
  useEffect(() => {
    widthsSv.value = widths;
  }, [widths, widthsSv]);
  const lefts = useDerivedValue(() => slotLefts(order.value, widthsSv.value, GAP));
  const tray: TrayState = { order, startOrder, widths: widthsSv, lefts, dragId };

  // Callbacks read the latest props through a ref, so the gestures never need rebuilding.
  const latest = useRef({ onRemove, onMove, haptics });
  useEffect(() => {
    latest.current = { onRemove, onMove, haptics };
  });
  const callbacks = useMemo<TrayCallbacks>(
    () => ({
      lift: () => {
        if (latest.current.haptics) Haptics.selectionAsync().catch(() => undefined);
      },
      slot: () => {
        if (latest.current.haptics) Haptics.selectionAsync().catch(() => undefined);
      },
      drop: (from, to) => {
        if (latest.current.haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        if (from !== to) latest.current.onMove(from, to);
      },
      remove: (id) => latest.current.onRemove(id),
    }),
    [],
  );

  const onChipLayout = useCallback((id: string, width: number) => {
    setWidths((prev) => (prev[id] === width ? prev : { ...prev, [id]: width }));
  }, []);

  // Bring a new pick into view once its chip has been measured.
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const prevCount = useRef(items.length);
  const scrollPending = useRef(false);
  useEffect(() => {
    if (items.length > prevCount.current) scrollPending.current = true;
    prevCount.current = items.length;
  }, [items.length]);
  const onContentSizeChange = () => {
    if (!scrollPending.current) return;
    scrollPending.current = false;
    scrollRef.current?.scrollToEnd({ animated: true });
  };

  const initialLefts = slotLefts(ids, widths, GAP);
  const contentWidth = Math.max(rowWidth(ids, widths, GAP), viewport);

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={(e: LayoutChangeEvent) => setViewport(e.nativeEvent.layout.width)}
      onContentSizeChange={onContentSizeChange}
      style={styles.trayScroll}
      contentContainerStyle={styles.trayContent}
    >
      <View style={{ width: contentWidth, height: CHIP_H }}>
        {items.map((item, index) => (
          <TrayChip
            key={item.id}
            item={item}
            index={index}
            count={items.length}
            initialLeft={initialLefts[item.id] ?? 0}
            tray={tray}
            callbacks={callbacks}
            onLayoutWidth={onChipLayout}
            onRemove={onRemove}
            onMove={onMove}
          />
        ))}
      </View>
    </ScrollView>
  );
}

interface TrayChipProps {
  item: PickItem;
  index: number;
  count: number;
  initialLeft: number;
  tray: TrayState;
  callbacks: TrayCallbacks;
  onLayoutWidth: (id: string, width: number) => void;
  onRemove: (id: string) => void;
  onMove: (from: number, to: number) => void;
}

/** Shared values one chip's gesture drives. */
interface ChipMotion {
  x: SharedValue<number>;
  startX: SharedValue<number>;
  lift: SharedValue<number>;
  press: SharedValue<number>;
}

/**
 * A chip's gesture: a long press then pan reorders, a quick tap removes. Built outside the
 * component (like the dial's makePan) because it writes shared values from worklets.
 */
function makeChipGesture(id: string, tray: TrayState, m: ChipMotion, callbacks: TrayCallbacks) {
  const { order, startOrder, widths, dragId } = tray;
  const { x, startX, lift, press } = m;
  const pan = Gesture.Pan()
    .activateAfterLongPress(LONG_PRESS_MS)
    .onStart(() => {
      'worklet';
      dragId.value = id;
      startOrder.value = order.value;
      startX.value = x.value;
      lift.value = withTiming(1, FAST);
      scheduleOnRN(callbacks.lift);
    })
    .onUpdate((e) => {
      'worklet';
      if (dragId.value !== id) return;
      x.value = startX.value + e.translationX;
      const before = startOrder.value;
      const from = before.indexOf(id);
      const w = widths.value;
      const to = targetIndex(from, e.translationX, before.map((k) => w[k] ?? 0), GAP);
      if (to !== order.value.indexOf(id)) {
        order.value = move(before, from, to);
        scheduleOnRN(callbacks.slot);
      }
    })
    .onEnd((_e, success) => {
      'worklet';
      if (dragId.value !== id) return;
      const before = startOrder.value;
      if (!success) order.value = before;
      const from = before.indexOf(id);
      const to = order.value.indexOf(id);
      x.value = withTiming(slotLefts(order.value, widths.value, GAP)[id] ?? 0, SNAP);
      if (success) scheduleOnRN(callbacks.drop, from, to);
    })
    .onFinalize(() => {
      'worklet';
      if (dragId.value === id) dragId.value = null;
      lift.value = withTiming(0, FAST);
    })
    .withTestId(`pick-chip-pan-${id}`);

  const tap = Gesture.Tap()
    .onBegin(() => {
      'worklet';
      press.value = withTiming(1, FAST);
    })
    .onEnd((_e, success) => {
      'worklet';
      if (success) scheduleOnRN(callbacks.remove, id);
    })
    .onFinalize(() => {
      'worklet';
      press.value = withTiming(0, FAST);
    })
    .withTestId(`pick-chip-tap-${id}`);

  // The pan (after a long press) wins; a quick tap removes the pick.
  return Gesture.Exclusive(pan, tap);
}

function TrayChip({ item, index, count, initialLeft, tray, callbacks, onLayoutWidth, onRemove, onMove }: TrayChipProps) {
  const { color, font, radius, metal } = useTheme();
  const { id } = item;
  const { order, startOrder, widths, lefts, dragId } = tray;

  const x = useSharedValue(initialLeft);
  const startX = useSharedValue(0);
  const lift = useSharedValue(0);
  const press = useSharedValue(0);

  // Follow this chip's slot (-1 until the shared order includes it). A dragged chip follows the
  // finger instead. A chip's first known slot is taken at once; later slot changes spring.
  useAnimatedReaction(
    () => lefts.value[id] ?? -1,
    (next, prev) => {
      if (next < 0 || next === prev || dragId.value === id) return;
      x.value = prev === null || prev < 0 ? next : withSpring(next, SPRING);
    },
  );

  const gesture = useMemo(
    () => makeChipGesture(id, { order, startOrder, widths, lefts, dragId }, { x, startX, lift, press }, callbacks),
    [id, order, startOrder, widths, lefts, dragId, x, startX, lift, press, callbacks],
  );

  const placeStyle = useAnimatedStyle(() => ({
    zIndex: dragId.value === id ? 2 : 1,
    transform: [{ translateX: x.value }],
  }));
  const glassBorder = color.glassBorder;
  const accent = color.accent;
  const chipStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(lift.value, [0, 1], [glassBorder, accent]),
    transform: [{ scale: (1 + (LIFT_SCALE - 1) * lift.value) * (1 - (1 - PRESS_SCALE) * press.value) }],
  }));

  const actions = [
    ...(index > 0 ? [{ name: 'moveLeft', label: 'Move left' }] : []),
    ...(index < count - 1 ? [{ name: 'moveRight', label: 'Move right' }] : []),
    { name: 'remove', label: 'Remove' },
  ];
  const onAccessibilityAction = (e: AccessibilityActionEvent) => {
    switch (e.nativeEvent.actionName) {
      case 'moveLeft':
        if (index > 0) onMove(index, index - 1);
        break;
      case 'moveRight':
        if (index < count - 1) onMove(index, index + 1);
        break;
      case 'remove':
      case 'activate':
        onRemove(id);
        break;
    }
  };

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        testID={`pick-chip-${id}`}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${index + 1}. ${item.name}`}
        accessibilityHint="Tap to remove. Long-press and drag to reorder."
        accessibilityActions={actions}
        onAccessibilityAction={onAccessibilityAction}
        onLayout={(e: LayoutChangeEvent) => onLayoutWidth(id, e.nativeEvent.layout.width)}
        exiting={FadeOut.duration(150)}
        style={[styles.chipPlace, placeStyle]}
      >
        <Animated.View entering={chipIn}>
          <Animated.View
            style={[
              styles.chip,
              { borderRadius: radius.pill, backgroundColor: color.glassFill, borderColor: color.glassBorder },
              chipStyle,
            ]}
          >
            <View style={[styles.badge, { backgroundColor: metal.body[2] }]}>
              <Metal height={16} />
              <Text style={[styles.badgeText, { fontFamily: font.mono, color: metal.ink }]}>{index + 1}</Text>
            </View>
            <Text style={[styles.chipName, { fontFamily: font.ui, color: color.text }]} numberOfLines={1}>
              {shortName(item.name)}
            </Text>
            <Text style={[styles.cross, { fontFamily: font.ui, color: color.textDim }]}>✕</Text>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, alignItems: 'center' },
  barWrap: { width: '100%', maxWidth: MAX_WIDTH },
  bar: { padding: 8, gap: 8 },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hint: { flex: 1, fontSize: 10.5, paddingLeft: 8 },
  trayScroll: { flexGrow: 0 },
  trayContent: { paddingVertical: 2 },
  chipPlace: { position: 'absolute', top: 0, left: 0, height: CHIP_H },
  chip: {
    height: CHIP_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 8,
    paddingRight: 12,
    borderWidth: 1,
  },
  badge: { width: 16, height: 16, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 9, fontVariant: ['tabular-nums'] },
  chipName: { fontSize: 11, maxWidth: 160 },
  cross: { fontSize: 10 },
});
