import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDb } from '../../src/db/DbProvider';
import { getSettings } from '../../src/db/repos/settings';
import { listWorkouts, workoutStats, type Workout } from '../../src/db/repos/workouts';
import { createFirstTimeGate } from '../../src/domain/firstTime';
import { cardIn } from '../../src/exercises/motion';
import { formatWorkoutDate } from '../../src/domain/history';
import { formatDuration, formatWeight } from '../../src/domain/units';
import type { Unit } from '../../src/domain/types';
import { useTabBarSpace } from '../../src/navigation/GlassTabBar';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Backdrop } from '../../src/ui/Backdrop';
import { ChromeText } from '../../src/ui/ChromeText';
import { Glass } from '../../src/ui/Glass';
import { Mono } from '../../src/ui/Mono';

const PAGE_SIZE = 20;
/** True once per app session, so the entrance stagger plays on the first focus only. */
const firstFocus = createFirstTimeGate();
const STAGGER_ROWS = 8;

/** Finished workouts, newest first, 20 at a time. Reloaded on focus so new and edited workouts show. */
export default function HistoryScreen() {
  const db = useDb();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const { color, font } = useTheme();
  const [unit, setUnit] = useState<Unit>(() => getSettings(db).unit);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [stagger, setStagger] = useState(false);

  useFocusEffect(
    useCallback(() => {
      // Unit is read on focus too, so a change in Settings shows here without a restart.
      setStagger(firstFocus());
      setUnit(getSettings(db).unit);
      const first = listWorkouts(db, PAGE_SIZE);
      setWorkouts(first);
      setHasMore(first.length === PAGE_SIZE);
    }, [db]),
  );

  const loadMore = () => {
    const last = workouts[workouts.length - 1];
    if (!hasMore || !last) return;
    const page = listWorkouts(db, PAGE_SIZE, last.startedAt, last.id);
    setWorkouts((prev) => [...prev, ...page]);
    setHasMore(page.length === PAGE_SIZE);
  };

  return (
    <Backdrop>
      <FlatList
        data={workouts}
        extraData={unit}
        keyExtractor={(w) => w.id}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: tabSpace }]}
        ListHeaderComponent={<ChromeText size={44}>HISTORY</ChromeText>}
        ListEmptyComponent={
          <Text style={[styles.empty, { fontFamily: font.ui, color: color.textDim }]}>
            No finished workouts yet. Finish a workout and it shows up here.
          </Text>
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        renderItem={({ item, index }) => (
          <WorkoutCard
            workout={item}
            unit={unit}
            enterIndex={stagger && index < STAGGER_ROWS ? index : null}
            onPress={() => router.push(`/history/${item.id}`)}
          />
        )}
      />
    </Backdrop>
  );
}

function WorkoutCard({
  workout,
  unit,
  enterIndex,
  onPress,
}: {
  workout: Workout;
  unit: Unit;
  enterIndex: number | null;
  onPress(): void;
}) {
  const { color, font } = useTheme();
  const stats = workoutStats(workout);
  const durationSec = ((workout.finishedAt ?? workout.startedAt) - workout.startedAt) / 1000;
  const names = workout.exercises.map((e) => e.exercise.name).join(' · ');
  const unitLabel = unit === 'lb' ? 'LB' : 'KG';
  const statStyle = { fontSize: 11, color: color.textDim };

  return (
    <Animated.View entering={enterIndex === null ? undefined : cardIn(enterIndex)}>
    <Pressable testID={`history-card-${workout.id}`} onPress={onPress} accessibilityRole="button" style={styles.cardWrap}>
      <Glass style={styles.card}>
        <Mono style={{ fontSize: 11, color: color.textDim }}>{formatWorkoutDate(workout.startedAt)}</Mono>
        <Text style={{ fontFamily: font.display, fontSize: 20, color: color.text, textTransform: 'uppercase' }} numberOfLines={1}>
          {workout.name}
        </Text>
        <View style={styles.statRow}>
          <Mono style={statStyle}>{formatDuration(durationSec)}</Mono>
          <Mono style={statStyle}>{`${formatWeight(stats.volumeKg, unit)} ${unitLabel}`}</Mono>
          <Mono style={statStyle}>{`${stats.sets} SETS`}</Mono>
          <Mono style={statStyle}>{`${stats.prs} PRS`}</Mono>
        </View>
        {names ? (
          <Text numberOfLines={2} style={{ fontFamily: font.ui, fontSize: 13, color: color.textDim }}>
            {names}
          </Text>
        ) : null}
      </Glass>
    </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
  },
  empty: {
    marginTop: 24,
    fontSize: 14,
  },
  cardWrap: {
    marginBottom: 12,
  },
  card: {
    padding: 12,
    gap: 4,
  },
  statRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 12,
    rowGap: 4,
    marginBottom: 4,
  },
});
