import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Tabs } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useDb } from '../db/DbProvider';
import { getSettings } from '../db/repos/settings';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from '../ui/Glass';
import { Gloss } from '../ui/Gloss';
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

const SPRING = { damping: 18, stiffness: 220, mass: 0.8 };

/** Fires the haptic for a tab press. `enabled` is the user's haptics setting. */
function tabHaptic(alreadyFocused: boolean, enabled: boolean): void {
  // TODO(human): decide which haptic (if any) a tab press gets.
}

export function GlassTabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const db = useDb();
  const insets = useSafeAreaInsets();
  const { color, font, radius } = useTheme();
  const [barWidth, setBarWidth] = useState(0);
  const slot = barWidth / state.routes.length; // the measured row is already inside the bar's padding
  const showLabel = slot >= 84; // narrow phones: icon only, so labels never truncate

  // The pill's x position, sprung toward the focused slot.
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = slot === 0 ? 0 : withSpring(state.index * slot, SPRING);
  }, [state.index, slot, x]);
  const pillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  const onLayout = (e: LayoutChangeEvent) => setBarWidth(e.nativeEvent.layout.width);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + BAR_GAP }]}>
      <Glass style={[styles.bar, { borderRadius: radius.pill }]}>
        <View style={styles.row} onLayout={onLayout} accessibilityRole="tablist">
          {slot > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[styles.pill, { width: slot, borderRadius: radius.pill, backgroundColor: color.accent }, pillStyle]}
            >
              <Gloss />
            </Animated.View>
          ) : null}

          {state.routes.map((route, index) => {
            const focused = index === state.index;
            const { options } = descriptors[route.key];
            const label = options.title ?? route.name;
            const ink = focused ? color.accentInk : color.textDim;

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
  item: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  label: { fontSize: 10.5, letterSpacing: 0.8 },
});
