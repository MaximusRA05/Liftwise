import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BarChart, type BarDatum } from '../../src/components/BarChart';
import { useDb } from '../../src/db/DbProvider';
import { getSettings } from '../../src/db/repos/settings';
import {
  exercisesDone,
  hasFinishedWorkouts,
  weeklySummary,
  type DoneExercise,
  type WeekSummary,
} from '../../src/db/repos/progress';
import { fromKg } from '../../src/domain/units';
import type { Unit } from '../../src/domain/types';
import { useTabBarSpace } from '../../src/navigation/GlassTabBar';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Backdrop } from '../../src/ui/Backdrop';
import { ChromeText } from '../../src/ui/ChromeText';
import { Glass } from '../../src/ui/Glass';
import { Mono } from '../../src/ui/Mono';
import { useChartPlay } from '../../src/ui/useChartPlay';

const WEEKS = 12;
/** Page padding (16 each side) and card padding (12 each side). */
const CHART_INSET = 56;
const CHART_HEIGHT = 130;

const weekLabel = (ms: number) => {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

const exerciseDate = (ms: number) => {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Weekly workouts and volume for the last 12 weeks, then the exercises done, most recent first.
 * Reloads on focus, so a new workout, a deleted one or a unit change shows without a remount.
 */
export default function ProgressScreen() {
  const db = useDb();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const { color, font } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const playKey = useChartPlay();
  const [unit, setUnit] = useState<Unit>('kg');
  const [weeks, setWeeks] = useState<WeekSummary[]>([]);
  const [exercises, setExercises] = useState<DoneExercise[]>([]);
  const [hasWorkouts, setHasWorkouts] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setUnit(getSettings(db).unit);
      setWeeks(weeklySummary(db, WEEKS, Date.now()));
      setExercises(exercisesDone(db));
      setHasWorkouts(hasFinishedWorkouts(db));
    }, [db]),
  );

  const chartWidth = Math.max(0, windowWidth - CHART_INSET);
  const countBars: BarDatum[] = weeks.map((w) => ({ label: weekLabel(w.weekStart), value: w.workouts }));
  const volumeBars: BarDatum[] = weeks.map((w) => ({
    label: weekLabel(w.weekStart),
    value: fromKg(w.volumeKg, unit),
  }));
  const volumeUnit = unit === 'lb' ? 'LB' : 'KG';

  return (
    <Backdrop>
      <FlatList
        data={hasWorkouts ? exercises : []}
        keyExtractor={(e) => e.id}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: tabSpace }]}
        ListHeaderComponent={
          <View>
            <ChromeText size={44}>PROGRESS</ChromeText>
            {hasWorkouts ? (
              <>
                <Glass style={styles.card}>
                  <Mono style={styles.caption}>WORKOUTS · LAST {WEEKS} WEEKS</Mono>
                  <BarChart bars={countBars} width={chartWidth} height={CHART_HEIGHT} playKey={playKey} />
                </Glass>
                <Glass style={styles.card}>
                  <Mono style={styles.caption}>{`VOLUME · ${volumeUnit} · LAST ${WEEKS} WEEKS`}</Mono>
                  <BarChart bars={volumeBars} width={chartWidth} height={CHART_HEIGHT} playKey={playKey} />
                </Glass>
                <Mono style={[styles.caption, styles.sectionCaption]}>EXERCISES</Mono>
              </>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          hasWorkouts ? undefined : (
            <Text testID="progress-empty" style={[styles.empty, { fontFamily: font.ui, color: color.textDim }]}>
              No finished workouts yet. Finish a workout and your progress shows up here.
            </Text>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            testID={`progress-exercise-${item.id}`}
            accessibilityRole="button"
            onPress={() => router.push(`/progress/${item.id}`)}
            style={styles.rowWrap}
          >
            <Glass style={styles.row}>
              <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.text, flex: 1 }} numberOfLines={1}>
                {item.name}
              </Text>
              <Mono style={{ fontSize: 11, color: color.textDim }}>{exerciseDate(item.lastStartedAt)}</Mono>
            </Glass>
          </Pressable>
        )}
      />
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
  },
  card: {
    padding: 12,
    marginBottom: 12,
  },
  caption: {
    fontSize: 11,
    marginBottom: 8,
    opacity: 0.6,
  },
  sectionCaption: {
    marginTop: 4,
    marginBottom: 8,
  },
  empty: {
    marginTop: 24,
    fontSize: 14,
  },
  rowWrap: {
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
});
