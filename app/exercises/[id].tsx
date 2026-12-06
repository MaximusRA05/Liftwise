import React from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDb } from '../../src/db/DbProvider';
import { EXERCISE_TYPES, getExercise } from '../../src/db/repos/exercises';
import { exerciseStats, formatDisplay, metricUnitLabel, METRIC_LABEL } from '../../src/db/repos/progress';
import { getSettings } from '../../src/db/repos/settings';
import { formatPrev } from '../../src/domain/setDisplay';
import { DATASET_CREDIT, MEDIA_CREDIT, MEDIA_CREDIT_URL, mediaFor, secondaryFor, stepsFor } from '../../src/exercises/catalog';
import { ExerciseDemo } from '../../src/exercises/ExerciseDemo';
import { usePickStore } from '../../src/exercises/pickStore';
import { goBack } from '../../src/navigation/goBack';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Backdrop } from '../../src/ui/Backdrop';
import { ChromeText } from '../../src/ui/ChromeText';
import { Glass } from '../../src/ui/Glass';
import { GlossButton } from '../../src/ui/GlossButton';
import { Mono } from '../../src/ui/Mono';
import { StatTile } from '../../src/ui/StatTile';

const MAX_WIDTH = 440;
const DEMO_SIZE = 300;

// One exercise: the looping demo, its muscles and equipment, your last and best, and the steps.
// With mode=pick (opened from the picker) the primary button hands the exercise back to the picker.
export default function ExerciseDetailScreen() {
  const db = useDb();
  const insets = useSafeAreaInsets();
  const { color, font, radius } = useTheme();
  const { id, mode } = useLocalSearchParams<{ id: string; mode?: string }>();
  const requestAdd = usePickStore((s) => s.requestAdd);

  const exercise = getExercise(db, id);
  const unit = getSettings(db).unit;
  const stats = exerciseStats(db, id, unit);
  const hasMedia = mediaFor(id) !== null;
  const steps = stepsFor(id);
  const typeLabel = EXERCISE_TYPES.find((t) => t.value === exercise?.type)?.label ?? '';

  if (!exercise) {
    return (
      <Backdrop>
        <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
          <GlossButton label="← Back" variant="ghost" onPress={() => goBack('/exercises')} />
          <Text style={[styles.missing, { fontFamily: font.ui, color: color.textDim }]}>Exercise not found.</Text>
        </View>
      </Backdrop>
    );
  }

  const chips = [exercise.muscle, ...secondaryFor(id), exercise.equipment, typeLabel].filter(Boolean);
  const bestValue = stats.best ? formatDisplay(stats.best.metric, stats.best.value) : '—';
  const bestLabel = stats.best ? `${METRIC_LABEL[stats.best.metric]} ${metricUnitLabel(stats.best.metric, unit)}` : 'BEST';

  const add = () => {
    requestAdd(id);
    goBack('/exercises');
  };

  return (
    <Backdrop>
      <ScrollView
        contentContainerStyle={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: 32 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <GlossButton label="← Back" variant="ghost" onPress={() => goBack('/exercises')} testID="exercise-back" />

        {hasMedia ? (
          <View style={styles.demoWrap}>
            <View style={[styles.demo, { backgroundColor: color.bg, borderColor: color.glassBorder, borderRadius: radius.lg + 4 }]}>
              <ExerciseDemo id={id} contentFit="contain" style={StyleSheet.absoluteFill} />
            </View>
            <Pressable accessibilityRole="link" onPress={() => Linking.openURL(MEDIA_CREDIT_URL)} hitSlop={8}>
              <Mono style={[styles.credit, { color: color.textDim }]}>{MEDIA_CREDIT}</Mono>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.titleWrap}>
          <ChromeText size={40}>{exercise.name}</ChromeText>
        </View>

        <View style={styles.chips}>
          {chips.map((c, i) => (
            <Glass key={`${c}-${i}`} style={[styles.chip, { borderRadius: radius.pill }]}>
              <Mono style={{ fontSize: 10, color: color.textDim, textTransform: 'uppercase' }}>{c}</Mono>
            </Glass>
          ))}
        </View>

        <View style={styles.stats}>
          <StatTile label="LAST" value={stats.last ? formatPrev(exercise.type, unit, stats.last) : '—'} />
          <StatTile label={bestLabel} value={bestValue} />
          <StatTile label="TIMES" value={String(stats.times)} />
        </View>

        {steps.length > 0 ? (
          <View style={styles.steps}>
            {steps.map((s, i) => (
              <View key={i} style={styles.step}>
                <Text style={[styles.stepNum, { fontFamily: font.mono, color: color.textDim }]}>{i + 1}.</Text>
                <Text style={[styles.stepText, { fontFamily: font.ui, color: color.textDim }]}>{s}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {hasMedia ? <Mono style={[styles.notice, { color: color.textDim }]}>{DATASET_CREDIT}</Mono> : null}

        {mode === 'pick' ? (
          <View style={styles.cta}>
            <GlossButton label="Add" onPress={add} testID="exercise-add" />
          </View>
        ) : null}
      </ScrollView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingHorizontal: 16 },
  missing: { textAlign: 'center', marginTop: 48, fontSize: 13 },
  demoWrap: { alignItems: 'center', marginTop: 12 },
  demo: { width: DEMO_SIZE, height: DEMO_SIZE, overflow: 'hidden', borderWidth: 1 },
  credit: { fontSize: 9, marginTop: 8 },
  titleWrap: { marginTop: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8, marginBottom: 14 },
  chip: { paddingVertical: 4, paddingHorizontal: 8 },
  stats: { flexDirection: 'row', gap: 8 },
  steps: { marginTop: 18, gap: 8 },
  step: { flexDirection: 'row', gap: 8 },
  stepNum: { fontSize: 11, width: 20, marginTop: 2 },
  stepText: { flex: 1, fontSize: 12.5, lineHeight: 18 },
  notice: { fontSize: 9, marginTop: 20 },
  cta: { marginTop: 20 },
});
