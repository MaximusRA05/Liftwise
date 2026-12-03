import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExerciseBlock } from '../src/components/ExerciseBlock';
import { useDb } from '../src/db/DbProvider';
import { getSettings } from '../src/db/repos/settings';
import {
  addExercise,
  addSet,
  completeSet,
  discardWorkout,
  finishWorkout,
  removeExercise,
  removeSet,
  setSuperset,
  uncompleteSet,
  updateSet,
  workoutStats,
  type WExercise,
  type WSet,
  type Workout,
} from '../src/db/repos/workouts';
import { nextFocus, shouldStartRest, type Focus, type FlowExercise } from '../src/domain/supersetFlow';
import { groupLabels, nextGroupLetter } from '../src/domain/supersetGroups';
import { formatDuration, formatWeight } from '../src/domain/units';
import type { SetField, SetType, Unit } from '../src/domain/types';
import { usePickStore } from '../src/exercises/pickStore';
import { useTheme } from '../src/theme/ThemeProvider';
import { ActionMenu, type MenuAction } from '../src/ui/ActionMenu';
import { Backdrop } from '../src/ui/Backdrop';
import { ChromeText } from '../src/ui/ChromeText';
import { Glass } from '../src/ui/Glass';
import { GlossButton } from '../src/ui/GlossButton';
import { Mono } from '../src/ui/Mono';
import { useWorkout } from '../src/workout/store';

export interface WorkoutScreenProps {
  /** Task 11 opens the radial dial on this field. Called after the screen records the selection. */
  onPressField?(setId: string, field: SetField): void;
  /**
   * Called after a set is completed. `next` is the set to focus (null when nothing is left).
   * `startRest` says whether the rest timer should start (Task 12).
   */
  onSetCompleted?(next: Focus | null, startRest: boolean): void;
}

/** The live gym screen: header with elapsed time and FINISH, stat tiles, then one block per exercise. */
export function WorkoutScreen({ onPressField, onSetCompleted }: WorkoutScreenProps = {}) {
  const db = useDb();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { color, font } = useTheme();
  const workout = useWorkout((s) => s.workout);
  const act = useWorkout((s) => s.act);
  const setFocus = useWorkout((s) => s.setFocus);
  const takePick = usePickStore((s) => s.takePick);
  const unit = useMemo<Unit>(() => getSettings(db).unit, [db]);

  const [now, setNow] = useState(() => Date.now());
  const [editing, setEditing] = useState<{ setId: string; field: SetField } | null>(null);
  const [menu, setMenu] = useState<{ title: string; actions: MenuAction[] } | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Exercises chosen on the library screen (mode=pick) are added when this screen regains focus.
  useFocusEffect(
    useCallback(() => {
      const ids = takePick('workout');
      const current = useWorkout.getState().workout;
      if (!ids || !current) return;
      act(db, (d) => {
        for (const id of ids) addExercise(d, current.id, id);
      });
    }, [db, takePick, act]),
  );

  if (!workout) {
    return (
      <Backdrop>
        <View style={[styles.empty, { paddingTop: insets.top + 24 }]}>
          <Text style={{ fontFamily: font.ui, color: color.textDim, marginBottom: 16 }}>No workout in progress.</Text>
          <GlossButton label="Back" variant="ghost" onPress={() => router.back()} testID="workout-back" />
        </View>
      </Backdrop>
    );
  }

  const stats = workoutStats(workout);
  const letters = groupLabels(workout.exercises);
  const unitLabel = unit === 'lb' ? 'LB' : 'KG';

  const pressField = (setId: string, field: SetField) => {
    setEditing({ setId, field });
    onPressField?.(setId, field);
  };

  const toggleSet = (setId: string) => {
    const owner = workout.exercises.find((e) => e.sets.some((s) => s.id === setId));
    const set = owner?.sets.find((s) => s.id === setId);
    if (!owner || !set) return;
    if (set.completed) {
      act(db, (d) => uncompleteSet(d, setId));
      return;
    }
    const flow = flowOf(workout);
    const justCompleted: Focus = { exerciseId: owner.id, setId };
    act(db, (d) => completeSet(d, setId, Date.now()));
    const next = nextFocus(flow, justCompleted);
    setFocus(next);
    onSetCompleted?.(next, shouldStartRest(flow, justCompleted));
  };

  const openSetMenu = (set: WSet) => {
    const changeType = (setType: SetType, label: string): MenuAction => ({
      label,
      onPress: () => act(db, (d) => updateSet(d, set.id, { setType })),
    });
    setMenu({
      title: 'SET',
      actions: [
        changeType('warmup', 'Warm-up'),
        changeType('drop', 'Drop'),
        changeType('failure', 'Failure'),
        changeType('normal', 'Normal'),
        { label: 'Delete', destructive: true, onPress: () => act(db, (d) => removeSet(d, set.id)) },
      ],
    });
  };

  const leaveSuperset = (wex: WExercise) => {
    const group = wex.supersetGroup;
    const others = workout.exercises.filter((e) => e.supersetGroup === group && e.id !== wex.id);
    // A group of one is not a superset, so the last remaining member leaves too.
    const ids = others.length === 1 ? [wex.id, others[0].id] : [wex.id];
    act(db, (d) => setSuperset(d, ids, null));
  };

  const confirmRemoveExercise = (wex: WExercise) => {
    Alert.alert(
      'Remove exercise?',
      `${wex.exercise.name} and its logged sets will be removed from this workout.`,
      [
        { text: 'Keep', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => act(db, (d) => removeExercise(d, wex.id)) },
      ],
    );
  };

  const openExerciseMenu = (wex: WExercise, index: number) => {
    const next = workout.exercises[index + 1];
    const actions: MenuAction[] = [];
    const alreadyTogether = next !== undefined && wex.supersetGroup !== null && wex.supersetGroup === next.supersetGroup;
    if (next && !alreadyTogether) {
      const group = wex.supersetGroup ?? next.supersetGroup ?? nextGroupLetter(workout.exercises.map((e) => e.supersetGroup));
      actions.push({
        label: 'Superset with next',
        onPress: () => act(db, (d) => setSuperset(d, [wex.id, next.id], group)),
      });
    }
    if (wex.supersetGroup) actions.push({ label: 'Remove from superset', onPress: () => leaveSuperset(wex) });
    actions.push({ label: 'Remove exercise', destructive: true, onPress: () => confirmRemoveExercise(wex) });
    setMenu({ title: wex.exercise.name.toUpperCase(), actions });
  };

  const finish = () => {
    const id = workout.id;
    act(db, (d) => finishWorkout(d, id, Date.now()));
    setFocus(null);
    router.back();
  };

  const discard = () => {
    Alert.alert('Discard workout?', 'This deletes the workout and every set logged in it. It cannot be undone.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          const id = workout.id;
          act(db, (d) => discardWorkout(d, id));
          setFocus(null);
          router.back();
        },
      },
    ]);
  };

  const elapsedSec = Math.max(0, (now - workout.startedAt) / 1000);

  return (
    <Backdrop>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 40 }]}
      >
        <View style={styles.header}>
          <View style={styles.rec}>
            <View style={[styles.dot, { backgroundColor: color.signal }]} />
            <Mono testID="workout-elapsed">{`REC ${formatDuration(elapsedSec)}`}</Mono>
          </View>
          <GlossButton label="Finish" onPress={finish} testID="workout-finish" />
        </View>

        <ChromeText size={44}>{workout.name}</ChromeText>

        <View style={styles.tiles}>
          <StatTile label="VOLUME" value={formatWeight(stats.volumeKg, unit)} unitLabel={unitLabel} />
          <StatTile label="SETS" value={String(stats.sets)} />
          <StatTile label="PRS" value={String(stats.prs)} />
        </View>

        {workout.exercises.map((wex, i) => (
          <ExerciseBlock
            key={wex.id}
            wex={wex}
            unit={unit}
            workoutId={workout.id}
            supersetLetter={wex.supersetGroup ? (letters.get(wex.supersetGroup) ?? null) : null}
            editing={editing}
            onPressField={pressField}
            onToggle={toggleSet}
            onLongPressSet={openSetMenu}
            onLongPressName={() => openExerciseMenu(wex, i)}
            onAddSet={() => act(db, (d) => addSet(d, wex.id))}
          />
        ))}

        <View style={styles.footer}>
          <GlossButton
            label="+ Add exercise"
            variant="ghost"
            onPress={() => router.push('/exercises?mode=pick&target=workout')}
            testID="add-exercise"
          />
          <GlossButton label="Discard" variant="ghost" onPress={discard} testID="workout-discard" />
        </View>
      </ScrollView>

      <ActionMenu
        visible={menu !== null}
        title={menu?.title ?? ''}
        actions={menu?.actions ?? []}
        onClose={() => setMenu(null)}
        testID="workout-menu"
      />
    </Backdrop>
  );
}

export default function WorkoutRoute() {
  return <WorkoutScreen />;
}

function flowOf(w: Workout): FlowExercise[] {
  return w.exercises.map((e) => ({
    id: e.id,
    group: e.supersetGroup,
    sets: e.sets.map((s) => ({ id: s.id, completed: s.completed })),
  }));
}

function StatTile({ label, value, unitLabel }: { label: string; value: string; unitLabel?: string }) {
  const { color, font } = useTheme();
  return (
    <Glass style={styles.tile}>
      <Mono style={{ fontSize: 10, color: color.textDim }}>{label}</Mono>
      <View style={styles.tileValue}>
        <Text style={{ fontFamily: font.display, fontSize: 26, color: color.text }}>{value}</Text>
        {unitLabel ? <Mono style={{ fontSize: 10, color: color.textDim, marginLeft: 4 }}>{unitLabel}</Mono> : null}
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  empty: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  content: {
    paddingHorizontal: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  rec: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  tiles: {
    flexDirection: 'row',
    gap: 8,
    marginVertical: 14,
  },
  tile: {
    flex: 1,
    padding: 10,
  },
  tileValue: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 2,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
});
