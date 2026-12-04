import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from './Glass';
import { Mono } from './Mono';

/** The live-workout chip: a glowing red dot and `REC mm:ss` in a glass pill. One of red's three uses. */
export function RecChip({ label, testID }: { label: string; testID?: string }) {
  const { color, radius } = useTheme();
  return (
    <Glass style={[styles.chip, { borderRadius: radius.pill }]}>
      <View style={[styles.dot, { backgroundColor: color.signal, boxShadow: `0 0 8px ${color.signal}` }]} />
      <Mono testID={testID} style={styles.label}>
        {label}
      </Mono>
    </Glass>
  );
}

const styles = StyleSheet.create({
  chip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 12 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: { fontSize: 11 },
});
