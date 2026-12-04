import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LineChart } from '../../src/components/LineChart';
import { useDb } from '../../src/db/DbProvider';
import { getExercise, type Exercise } from '../../src/db/repos/exercises';
import { getSettings } from '../../src/db/repos/settings';
import {
  METRIC_LABEL,
  bestPoint,
  displaySeries,
  exerciseSeries,
  formatDisplay,
  metricUnitLabel,
  metricsFor,
  toDisplay,
  type Metric,
  type Point,
} from '../../src/db/repos/progress';
import { formatWorkoutDate } from '../../src/domain/history';
import type { Unit } from '../../src/domain/types';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Backdrop } from '../../src/ui/Backdrop';
import { FilterChip } from '../../src/ui/FilterChip';
import { GlossButton } from '../../src/ui/GlossButton';
import { Glass } from '../../src/ui/Glass';
import { Mono } from '../../src/ui/Mono';
import { useChartPlay } from '../../src/ui/useChartPlay';
import { goBack } from '../../src/navigation/goBack';

const CHART_HEIGHT = 220;
/** Page padding (16 each side) and card padding (14 each side). */
const CHART_INSET = 60;

interface Loaded {
  exercise: Exercise;
  unit: Unit;
  series: Record<Metric, Point[]>;
}

/**
 * Progress for one exercise: a chart for each metric its type reports, and the best value per metric
 * with its date. Reloads on focus, so a unit change or a new workout shows without a remount.
 */
export default function ExerciseProgressScreen() {
  const { exerciseId } = useLocalSearchParams<{ exerciseId: string }>();
  const db = useDb();
  const insets = useSafeAreaInsets();
  const { color, font } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const playKey = useChartPlay();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [chosen, setChosen] = useState<Metric | null>(null);

  useFocusEffect(
    useCallback(() => {
      const exercise = exerciseId ? getExercise(db, exerciseId) : null;
      if (!exercise) {
        setNotFound(true);
        setLoaded(null);
        return;
      }
      const series = {} as Record<Metric, Point[]>;
      for (const m of metricsFor(exercise.type)) series[m] = exerciseSeries(db, exercise.id, m);
      setNotFound(false);
      setLoaded({ exercise, unit: getSettings(db).unit, series });
    }, [db, exerciseId]),
  );

  const metrics = useMemo(() => (loaded ? metricsFor(loaded.exercise.type) : []), [loaded]);

  if (notFound || !loaded) {
    return (
      <Backdrop>
        <View style={[styles.center, { paddingTop: insets.top + 24 }]}>
          <Text style={{ fontFamily: font.ui, color: color.textDim, marginBottom: 16 }}>Exercise not found.</Text>
          <GlossButton label="Back" variant="ghost" onPress={() => goBack()} testID="progress-back" />
        </View>
      </Backdrop>
    );
  }

  const { exercise, unit, series } = loaded;
  const active: Metric = chosen && metrics.includes(chosen) ? chosen : metrics[0];
  const activePoints = displaySeries(active, series[active], unit);
  const chartWidth = Math.max(0, windowWidth - CHART_INSET);
  const hasAnyData = metrics.some((m) => series[m].length > 0);

  return (
    <Backdrop>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }]}>
        <GlossButton label="Back" variant="ghost" onPress={() => goBack()} testID="progress-back" />
        <Text
          testID="progress-title"
          style={{ fontFamily: font.display, fontSize: 32, color: color.text, marginTop: 12 }}
          numberOfLines={2}
        >
          {exercise.name.toUpperCase()}
        </Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips}>
          {metrics.map((m) => (
            <FilterChip
              key={m}
              testID={`metric-${m}`}
              label={METRIC_LABEL[m]}
              selected={m === active}
              onPress={() => setChosen(m)}
            />
          ))}
        </ScrollView>

        <Glass style={styles.card}>
          {activePoints.length === 0 ? (
            <Text testID="progress-no-data" style={{ fontFamily: font.ui, color: color.textDim, fontSize: 14 }}>
              No data for this metric yet. Finish a workout with this exercise and it shows up here.
            </Text>
          ) : (
            <View testID="progress-chart" accessible accessibilityLabel={`${METRIC_LABEL[active]} chart`}>
              <LineChart
                data={activePoints}
                unitLabel={metricUnitLabel(active, unit)}
                width={chartWidth}
                height={CHART_HEIGHT}
                playKey={playKey}
                formatValue={(v) => formatDisplay(active, v)}
              />
            </View>
          )}
        </Glass>

        <Glass style={styles.card}>
          <Mono style={styles.caption}>RECORDS</Mono>
          {hasAnyData ? (
            metrics.map((m) => {
              const best = bestPoint(m, exercise.type, series[m]);
              if (!best) return null;
              return (
                <View key={m} testID={`record-${m}`} style={styles.recordRow}>
                  <Mono style={{ fontSize: 11, color: color.textDim, flex: 1 }}>{METRIC_LABEL[m]}</Mono>
                  <Text style={{ fontFamily: font.display, fontSize: 24, color: color.text }}>
                    {formatDisplay(m, toDisplay(m, best.v, unit))}
                  </Text>
                  <Mono style={{ fontSize: 11, color: color.textDim, marginLeft: 12 }}>{formatWorkoutDate(best.t)}</Mono>
                </View>
              );
            })
          ) : (
            <Text style={{ fontFamily: font.ui, color: color.textDim, fontSize: 14 }}>No records yet.</Text>
          )}
        </Glass>
      </ScrollView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  chips: {
    marginTop: 16,
    marginBottom: 12,
  },
  card: {
    padding: 14,
    marginBottom: 12,
  },
  caption: {
    fontSize: 11,
    marginBottom: 10,
  },
  recordRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    paddingVertical: 6,
  },
});
