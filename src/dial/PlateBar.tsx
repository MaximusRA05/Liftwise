import React from 'react';
import { StyleSheet, View } from 'react-native';
import { plateCaption, plateSetFor, platesPerSide } from '../domain/plates';
import type { Unit } from '../domain/types';
import { useTheme } from '../theme/ThemeProvider';
import { Mono } from '../ui/Mono';

const MAX_H = 40;
const MIN_H = 18;
const CAPTION_H = 14;
/** Fixed height so the sheet never shifts as plates and the caption change. */
const WRAP_H = MAX_H + 6 + CAPTION_H;

/** A barbell with the plates for one side drawn on both ends, and a caption listing them. `total` is in display units. */
export function PlateBar({ total, unit }: { total: number; unit: Unit }) {
  const { color } = useTheme();
  const { bar, plates: available } = plateSetFor(unit);
  const load = platesPerSide(total, bar, available);
  if (!load) return <View style={styles.wrap} />;
  const heaviest = Math.max(...available);
  const caption = plateCaption(total, unit);

  const plateViews = load.plates.map((p, i) => (
    // Plain views keyed by position: Reanimated `entering` on views that come and go every drag
    // step crashed Android ("null child in dispatchGetDisplayList").
    <View
      key={i}
      style={{
        width: 7,
        height: MIN_H + (MAX_H - MIN_H) * (p / heaviest),
        borderRadius: 2,
        backgroundColor: color.accent,
        opacity: 0.85,
      }}
    />
  ));

  return (
    <View style={styles.wrap}>
      <View style={styles.bar}>
        <View style={styles.side}>{[...plateViews].reverse()}</View>
        <View style={[styles.shaft, { backgroundColor: color.textDim }]} />
        <View style={styles.side}>{plateViews}</View>
      </View>
      <Mono
        testID="plate-caption"
        numberOfLines={1}
        style={{ fontSize: 11, lineHeight: CAPTION_H, height: CAPTION_H, alignSelf: 'stretch', color: color.textDim, textAlign: 'center' }}
      >
        {caption}
      </Mono>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: WRAP_H, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end', gap: 6, marginTop: 8 },
  bar: { height: MAX_H, flexDirection: 'row', alignItems: 'center' },
  side: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  shaft: { width: 72, height: 4, borderRadius: 2, marginHorizontal: 4 },
});
