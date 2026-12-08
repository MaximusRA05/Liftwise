import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDb } from '../../src/db/DbProvider';
import { listRoutines, reorderRoutines, type Routine } from '../../src/db/repos/routines';
import { formatDuration } from '../../src/domain/units';
import { useTabBarSpace } from '../../src/navigation/GlassTabBar';
import { useTheme } from '../../src/theme/ThemeProvider';
import { ChromeText } from '../../src/ui/ChromeText';
import { Glass } from '../../src/ui/Glass';
import { GlossButton } from '../../src/ui/GlossButton';
import { Mono } from '../../src/ui/Mono';
import { RecChip } from '../../src/ui/RecChip';
import { useWorkout } from '../../src/workout/store';

export default function TrainScreen() {
  const db = useDb();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const { color, font } = useTheme();
  const workout = useWorkout((s) => s.workout);
  const start = useWorkout((s) => s.start);
  const startFromRoutine = useWorkout((s) => s.startFromRoutine);
  const [routines, setRoutines] = useState<Routine[]>(() => listRoutines(db));

  // Reload on focus so routines saved or deleted in the editor show up when this tab is shown again.
  useFocusEffect(
    useCallback(() => {
      setRoutines(listRoutines(db));
    }, [db]),
  );

  const open = () => router.push('/workout');

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= routines.length) return;
    const next = [...routines];
    [next[index], next[target]] = [next[target], next[index]];
    reorderRoutines(db, next.map((r) => r.id));
    setRoutines(listRoutines(db));
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={[styles.screen, { paddingTop: insets.top + 16, paddingBottom: tabSpace }]}>
        <ChromeText size={44}>TRAIN</ChromeText>

        {workout ? (
          <ResumeBanner name={workout.name} startedAt={workout.startedAt} onResume={open} />
        ) : (
          <GlossButton
            label="Start empty workout"
            onPress={() => {
              // A second tap can land before this button swaps to the resume banner: just open the workout.
              if (!useWorkout.getState().workout) start(db, {});
              open();
            }}
            testID="start-empty-workout"
          />
        )}

        <View style={styles.sectionHeader}>
          <Mono style={{ fontSize: 11, color: color.textDim }}>ROUTINES</Mono>
          <GlossButton label="New routine" variant="ghost" onPress={() => router.push('/routine/new')} testID="routine-new" />
        </View>

        {routines.length === 0 ? (
          <Text style={[styles.empty, { fontFamily: font.ui, color: color.textDim }]}>
            No routines yet. Create one to start a workout from a plan.
          </Text>
        ) : null}

        {routines.map((routine, index) => (
          <RoutineCard
            key={routine.id}
            routine={routine}
            canMoveUp={index > 0}
            canMoveDown={index < routines.length - 1}
            // Starting is refused while a workout is active, so the button is hidden then, as START EMPTY is.
            showStart={workout === null}
            onStart={() => {
              startFromRoutine(db, routine.id);
              open();
            }}
            onEdit={() => router.push(`/routine/${routine.id}`)}
            onMoveUp={() => move(index, -1)}
            onMoveDown={() => move(index, 1)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

function RoutineCard({
  routine,
  canMoveUp,
  canMoveDown,
  showStart,
  onStart,
  onEdit,
  onMoveUp,
  onMoveDown,
}: {
  routine: Routine;
  canMoveUp: boolean;
  canMoveDown: boolean;
  showStart: boolean;
  onStart(): void;
  onEdit(): void;
  onMoveUp(): void;
  onMoveDown(): void;
}) {
  const { color, font } = useTheme();
  const names = routine.exercises.map((e) => e.exercise.name).join(' · ');
  return (
    <Glass style={styles.card} testID={`routine-card-${routine.id}`}>
      <Text style={{ fontFamily: font.display, fontSize: 20, color: color.text, textTransform: 'uppercase' }}>{routine.name}</Text>
      <Mono style={{ fontSize: 10, color: color.textDim }}>{`${routine.exercises.length} EXERCISES`}</Mono>
      {names ? (
        <Text numberOfLines={2} style={{ fontFamily: font.ui, fontSize: 13, color: color.textDim }}>
          {names}
        </Text>
      ) : null}
      <View style={styles.cardRow}>
        <View style={styles.cardActions}>
          {showStart ? (
            <GlossButton label="Start" onPress={onStart} testID={`routine-start-${routine.id}`} />
          ) : null}
          <GlossButton label="Edit" variant="ghost" onPress={onEdit} testID={`routine-edit-${routine.id}`} />
        </View>
        <View style={styles.cardActions}>
          <ArrowButton label="Move up" glyph="↑" disabled={!canMoveUp} onPress={onMoveUp} testID={`routine-up-${routine.id}`} />
          <ArrowButton label="Move down" glyph="↓" disabled={!canMoveDown} onPress={onMoveDown} testID={`routine-down-${routine.id}`} />
        </View>
      </View>
    </Glass>
  );
}

/** A small accessible arrow control for reordering. Disabled at the ends of the list. */
function ArrowButton({
  label,
  glyph,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  glyph: string;
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { color, font, radius } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={[
        styles.arrow,
        { borderRadius: radius.pill, borderWidth: 1, borderColor: color.glassBorder, opacity: disabled ? 0.35 : 1 },
      ]}
    >
      <Text style={{ fontFamily: font.uiBold, fontSize: 14, color: color.text }}>{glyph}</Text>
    </Pressable>
  );
}

/** Shown while a workout is unfinished, so a killed app resumes where it left off. */
function ResumeBanner({ name, startedAt, onResume }: { name: string; startedAt: number; onResume: () => void }) {
  const { color, font } = useTheme();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <Glass style={styles.banner} testID="resume-banner">
      <Text style={{ fontFamily: font.display, fontSize: 20, color: color.text, textTransform: 'uppercase' }}>{name}</Text>
      <View style={styles.bannerRow}>
        <RecChip label={`REC ${formatDuration(Math.max(0, (now - startedAt) / 1000))}`} />
        <GlossButton label="Resume" onPress={onResume} testID="resume-workout" />
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  screen: {
    paddingHorizontal: 16,
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  empty: {
    fontSize: 14,
  },
  card: {
    padding: 12,
    gap: 8,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  arrow: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    padding: 12,
    gap: 12,
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
