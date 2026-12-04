import React from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TAB_BAR_HEIGHT } from '../navigation/GlassTabBar';
import { useTheme } from '../theme/ThemeProvider';
import { Sheen } from './Sheen';

const STAGGER = 80;
const PERIOD = 1100;
const SHINE = 0.16;

/**
 * Shown while the database and fonts load (DESIGN.md §5): the Train screen as dim bones with a
 * liquid-metal shine flowing over them. Uses no custom fonts, so it can render before they load.
 * The shine is the one loop besides the REC dot.
 */
export function LaunchSkeleton() {
  const { color, radius } = useTheme();
  const insets = useSafeAreaInsets();

  let order = 0;
  const bone = (width: DimensionValue, height: number, r: number = radius.md) => (
    <View style={{ width, height, borderRadius: r, backgroundColor: color.rowDone, overflow: 'hidden' }}>
      <Sheen loop={{ delay: order++ * STAGGER, period: PERIOD }} strength={SHINE} />
    </View>
  );

  return (
    <View
      testID="launch-skeleton"
      accessibilityLabel="Loading"
      style={[styles.screen, { backgroundColor: color.bg, paddingTop: insets.top + 16 }]}
    >
      {bone(150, 44, radius.sm)}
      {bone(170, 36, radius.pill)}
      <View style={styles.sectionHeader}>
        {bone(80, 12, radius.sm)}
        {bone(120, 36, radius.pill)}
      </View>
      {bone('100%', 96, radius.lg)}
      {bone('100%', 96, radius.lg)}
      {bone('100%', 96, radius.lg)}

      <View style={[styles.barWrap, { bottom: insets.bottom + 12 }]}>
        <View style={styles.bar}>{bone('100%', TAB_BAR_HEIGHT, radius.pill)}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16, gap: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  barWrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  bar: { width: '100%', maxWidth: 440 },
});
