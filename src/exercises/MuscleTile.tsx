import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { popIn } from './motion';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from '../ui/Glass';
import { Metal } from '../ui/Metal';
import { Mono } from '../ui/Mono';

const STAGGER_MS = 25;

export interface MuscleTileProps {
  muscle: string;
  /** Exercises in this muscle. */
  count: number;
  /** Picks from this muscle; a badge replaces the arrow when above 0. */
  picks: number;
  index: number;
  onPress: (muscle: string) => void;
}

/** One glass tile on the picker's top level: muscle name, exercise count, and an arrow or pick badge. */
export function MuscleTile({ muscle, count, picks, index, onPress }: MuscleTileProps) {
  const { color, font, radius, metal } = useTheme();
  const countLabel = `${count} ${count === 1 ? 'exercise' : 'exercises'}`;
  return (
    <Animated.View style={styles.cell} entering={FadeIn.duration(180).delay(index * STAGGER_MS)}>
      <Pressable
        testID={`muscle-tile-${muscle}`}
        accessibilityRole="button"
        accessibilityLabel={`${muscle}, ${countLabel}${picks > 0 ? `, ${picks} picked` : ''}`}
        onPress={() => onPress(muscle)}
        style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }] })}
      >
        <Glass style={styles.tile}>
          <Text style={[styles.name, { fontFamily: font.display, color: color.text }]} numberOfLines={1}>
            {muscle}
          </Text>
          <Mono style={[styles.count, { color: color.textDim }]}>{countLabel}</Mono>
          <View style={styles.corner} pointerEvents="none">
            {picks > 0 ? (
              <Animated.View
                testID={`muscle-picks-${muscle}`}
                entering={popIn}
                style={[styles.badge, { backgroundColor: metal.body[2], borderRadius: radius.pill }]}
              >
                <Metal height={16} />
                <Text style={[styles.badgeText, { fontFamily: font.mono, color: metal.ink }]}>{picks}</Text>
              </Animated.View>
            ) : (
              <Mono style={[styles.arrow, { color: color.textDim }]}>→</Mono>
            )}
          </View>
        </Glass>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cell: { flex: 1 },
  tile: { padding: 12, minHeight: 64 },
  name: { fontSize: 20, textTransform: 'uppercase', paddingRight: 32 },
  count: { fontSize: 9.5, marginTop: 2, textTransform: 'uppercase' },
  corner: { position: 'absolute', top: 12, right: 12 },
  badge: { minWidth: 20, height: 16, paddingHorizontal: 4, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 9, fontVariant: ['tabular-nums'] },
  arrow: { fontSize: 10 },
});
