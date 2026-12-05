import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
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
import { TabIcon, type TabIconName } from './TabIcon';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

export const TAB_BAR_HEIGHT = 64;
const BAR_PAD = 6;
const BAR_GAP = 12; // space between the bar and the bottom safe area
const MAX_WIDTH = 440; // keeps the bar phone-sized on a wide web window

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
  // instead of jumping.
  const now = stretchFrame(from.value, to.value, slot, progress.value, fromWidth.value);
  from.value = now.left;
  fromWidth.value = now.width;
  to.value = target;
  progress.value = 0;
  progress.value = withTiming(1, { duration: LIQUID_MS, easing: LIQUID_EASE });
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
  const slot = barWidth / state.routes.length; // the measured row is already inside the bar's padding
  const showLabel = slot >= 84; // narrow phones: icon only, so labels never truncate

  // The pill stretches toward the focused slot (stretchFrame). First layout and a resized bar
  // snap it into place instead.
  const from = useSharedValue(0);
  const fromWidth = useSharedValue(0);
  const to = useSharedValue(0);
  const progress = useSharedValue(1);
  const lastSlot = useRef(0);
  useEffect(() => {
    const snap = slot === 0 || slot !== lastSlot.current;
    lastSlot.current = slot;
    movePill({ from, fromWidth, to, progress }, state.index * slot, slot, snap);
  }, [state.index, slot, from, fromWidth, to, progress]);
  const pillStyle = useAnimatedStyle(() => {
    const f = stretchFrame(from.value, to.value, slot, progress.value, fromWidth.value);
    return { width: f.width, transform: [{ translateX: f.left }, { scaleY: f.scaleY }] };
  });
  // The chrome is drawn once at the resting slot size and scaled to the pill's live width,
  // so the stretch never shows an undrawn strip (an SVG does not redraw per frame).
  const chromeStyle = useAnimatedStyle(() => {
    const f = stretchFrame(from.value, to.value, slot, progress.value, fromWidth.value);
    return { transform: [{ translateX: (f.width - slot) / 2 }, { scaleX: f.width / slot }] };
  });

  const onLayout = (e: LayoutChangeEvent) => setBarWidth(e.nativeEvent.layout.width);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + BAR_GAP }]}>
      <Glass style={[styles.bar, { borderRadius: radius.pill }]}>
        <View style={styles.row} onLayout={onLayout} accessibilityRole="tablist">
          {slot > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[styles.pill, { borderRadius: radius.pill, backgroundColor: metal.body[2] }, pillStyle]}
              onLayout={(e: LayoutChangeEvent) => setPillHeight(e.nativeEvent.layout.height)}
            >
              <Animated.View style={[styles.chrome, { width: slot }, chromeStyle]}>
                <Metal height={pillHeight} />
              </Animated.View>
              <Sheen trigger={state.index} />
            </Animated.View>
          ) : null}

          {state.routes.map((route, index) => {
            const focused = index === state.index;
            const { options } = descriptors[route.key];
            const label = options.title ?? route.name;
            const ink = focused ? metal.ink : color.textDim;

            const onPress = () => {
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
                onPress={onPress}
                onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
                style={({ pressed }) => [styles.item, { transform: [{ scale: pressed ? 0.92 : 1 }] }]}
              >
                <TabIcon name={iconFor(route.name)} color={ink} />
                {focused && showLabel ? (
                  <Animated.View entering={FadeIn.duration(180)}>
                    <Text style={[styles.label, { color: ink, fontFamily: font.mono }]} numberOfLines={1}>
                      {label.toUpperCase()}
                    </Text>
                  </Animated.View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </Glass>
    </View>
  );
}

function iconFor(routeName: string): TabIconName {
  if (routeName === 'history' || routeName === 'progress' || routeName === 'settings') return routeName;
  return 'train';
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  bar: { width: '100%', maxWidth: MAX_WIDTH, height: TAB_BAR_HEIGHT, padding: BAR_PAD },
  row: { flex: 1, flexDirection: 'row' },
  pill: { position: 'absolute', top: 0, bottom: 0, left: 0, overflow: 'hidden' },
  chrome: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  item: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  label: { fontSize: 10.5, letterSpacing: 0.8 },
});
