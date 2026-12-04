import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from './Glass';
import { Mono } from './Mono';

/** A labelled figure in a row of tiles at the top of a workout screen. */
export function StatTile({ label, value, unitLabel }: { label: string; value: string; unitLabel?: string }) {
  const { color, font } = useTheme();
  return (
    <Glass style={styles.tile}>
      <Mono style={{ fontSize: 10, color: color.textDim }}>{label}</Mono>
      <View style={styles.tileValue}>
        <Text style={{ fontFamily: font.display, fontSize: 26, color: color.text, fontVariant: ['tabular-nums'] }}>{value}</Text>
        {unitLabel ? <Mono style={{ fontSize: 10, color: color.textDim, marginLeft: 4 }}>{unitLabel}</Mono> : null}
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    padding: 12,
  },
  tileValue: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 4,
  },
});
