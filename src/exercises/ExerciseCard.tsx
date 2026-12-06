import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { Exercise } from '../db/repos/exercises';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from '../ui/Glass';
import { Mono } from '../ui/Mono';
import { useSvgId } from '../ui/useSvgId';
import { mediaFor } from './catalog';
import { ExerciseDemo } from './ExerciseDemo';

const CARD_RADIUS = 18;

export interface ExerciseCardProps {
  exercise: Exercise;
  picking: boolean;
  /** 1-based position in the pick tray, or null when not picked. */
  position: number | null;
  onPress: (exercise: Exercise) => void;
  /** Opens the detail screen. Shown as an info button in pick mode. */
  onInfo: (exercise: Exercise) => void;
}

/** A grid card of the picker: the animated demo, a dark fade, the name and the muscle line. */
export function ExerciseCard({ exercise, picking, position, onPress, onInfo }: ExerciseCardProps) {
  const { color, font, metal } = useTheme();
  const shadeId = useSvgId('shade');
  const hasMedia = mediaFor(exercise.id) !== null;
  const selected = picking && position !== null;

  const caption = (
    <View style={styles.cap}>
      <Text style={[styles.name, { fontFamily: font.display, color: color.text }]} numberOfLines={2}>
        {exercise.name}
      </Text>
      <Mono style={[styles.meta, { color: color.textDim }]}>
        {exercise.muscle} · {exercise.equipment}
      </Mono>
    </View>
  );

  return (
    <Pressable
      testID={`exercise-card-${exercise.id}`}
      accessibilityRole={picking ? 'checkbox' : 'button'}
      accessibilityLabel={exercise.name}
      accessibilityState={picking ? { checked: selected } : undefined}
      onPress={() => onPress(exercise)}
      onLongPress={() => onInfo(exercise)}
      style={({ pressed }) => [styles.card, { opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}
    >
      {hasMedia ? (
        <View style={[styles.fill, { backgroundColor: color.bg, borderColor: selected ? metal.body[2] : color.glassBorder, borderWidth: selected ? 2 : 1 }]}>
          <ExerciseDemo id={exercise.id} style={StyleSheet.absoluteFill} />
          <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" pointerEvents="none">
            <Defs>
              <LinearGradient id={shadeId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0.35" stopColor={color.bg} stopOpacity={0} />
                <Stop offset="1" stopColor={color.bg} stopOpacity={0.92} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${shadeId})`} />
          </Svg>
          {caption}
        </View>
      ) : (
        <Glass style={[styles.fill, { borderRadius: CARD_RADIUS, borderColor: selected ? metal.body[2] : color.glassBorder, borderWidth: selected ? 2 : 1 }]}>
          {caption}
        </Glass>
      )}

      {picking ? (
        <>
          {selected ? (
            <View style={[styles.badge, { backgroundColor: metal.body[2] }]}>
              <Text style={[styles.badgeText, { fontFamily: font.displayHeavy, color: metal.ink }]}>{position}</Text>
            </View>
          ) : null}
          <Pressable
            testID={`exercise-info-${exercise.id}`}
            accessibilityRole="button"
            accessibilityLabel={`${exercise.name} details`}
            onPress={() => onInfo(exercise)}
            hitSlop={8}
            style={[styles.info, { backgroundColor: color.glassFallback, borderColor: color.glassBorder }]}
          >
            <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={color.text} strokeWidth={1.8} strokeLinecap="round">
              <Circle cx={12} cy={12} r={9} />
              <Path d="M12 11v5M12 8h.01" />
            </Svg>
          </Pressable>
        </>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', aspectRatio: 3 / 4 },
  fill: { flex: 1, borderRadius: CARD_RADIUS, overflow: 'hidden' },
  cap: { position: 'absolute', left: 10, right: 10, bottom: 10 },
  name: { fontSize: 17, lineHeight: 18, textTransform: 'uppercase' },
  meta: { fontSize: 9, marginTop: 4, textTransform: 'uppercase' },
  badge: { position: 'absolute', top: 8, right: 8, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 15 },
  info: { position: 'absolute', top: 8, left: 8, width: 26, height: 26, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
