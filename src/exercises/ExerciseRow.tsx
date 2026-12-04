import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { Exercise } from '../db/repos/exercises';
import { useTheme } from '../theme/ThemeProvider';
import { CheckBox } from '../ui/CheckBox';
import { Mono } from '../ui/Mono';

/** Entry stagger per row, capped so a long list never makes the lifter wait (DESIGN.md §5). */
const STAGGER_MS = 22;
const STAGGER_CAP = 12;

export interface ExerciseRowProps {
  exercise: Exercise;
  /** Pick mode: shows the checkbox and makes the row selectable. */
  picking: boolean;
  /** 1-based position in the pick tray, or null when not picked. */
  position: number | null;
  /** Summary of the last session's top set, e.g. `80 × 8`, or null when never done. */
  last: string | null;
  /** Index in the visible list, for the entry stagger. */
  index: number;
  onToggle: (exercise: Exercise) => void;
}

export function ExerciseRow({ exercise, picking, position, last, index, onToggle }: ExerciseRowProps) {
  const { color, font } = useTheme();
  const selected = picking && position !== null;

  // The checkbox pops from 0.7 to 1 when the row becomes selected. No overshoot.
  const pop = useSharedValue(1);
  const wasSelected = useRef(selected);
  useEffect(() => {
    if (selected && !wasSelected.current) {
      pop.value = 0.7;
      pop.value = withTiming(1, { duration: 160, easing: Easing.out(Easing.cubic) });
    }
    wasSelected.current = selected;
  }, [selected, pop]);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  const toggle = () => onToggle(exercise);

  return (
    <Animated.View entering={FadeIn.duration(180).delay(Math.min(index, STAGGER_CAP) * STAGGER_MS)}>
      <Pressable
        testID={`exercise-row-${exercise.id}`}
        accessibilityRole={picking ? 'checkbox' : 'text'}
        accessibilityLabel={exercise.name}
        accessibilityState={picking ? { checked: selected } : undefined}
        accessibilityHint={picking && position !== null ? `Pick ${position}` : undefined}
        disabled={!picking}
        onPress={toggle}
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: selected ? color.rowDone : 'transparent',
            borderColor: selected ? color.lineStrong : 'transparent',
            transform: [{ scale: pressed && picking ? 0.98 : 1 }],
          },
        ]}
      >
        {picking ? (
          <Animated.View style={popStyle}>
            <CheckBox
              checked={selected}
              label={position !== null ? String(position) : undefined}
              onPress={toggle}
              testID={`exercise-check-${exercise.id}`}
            />
          </Animated.View>
        ) : null}
        <View style={styles.body}>
          <Text style={[styles.name, { fontFamily: font.ui, color: color.text }]} numberOfLines={1}>
            {exercise.name}
          </Text>
          <Mono style={[styles.meta, { color: color.textDim }]}>
            {exercise.muscle} · {exercise.equipment}
          </Mono>
        </View>
        {last ? (
          <Mono testID={`exercise-last-${exercise.id}`} style={[styles.last, { color: color.textDim }]}>
            LAST:[{last}]
          </Mono>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  body: { flex: 1, minWidth: 0 },
  name: { fontSize: 14 },
  meta: { fontSize: 9.5, marginTop: 2, textTransform: 'uppercase' },
  last: { fontSize: 9.5, fontVariant: ['tabular-nums'] },
});
