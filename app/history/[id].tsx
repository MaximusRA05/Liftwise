import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getCoachNote } from '../../src/db/repos/ai';
import { ExerciseBlock } from '../../src/components/ExerciseBlock';
import { useDb } from '../../src/db/DbProvider';
import { getSettings } from '../../src/db/repos/settings';
import {
  deleteWorkout,
  editFinishedSet,
  getWorkout,
  previousSessionSets,
  removeSet,
  workoutStats,
  type WExercise,
  type WSet,
  type Workout,
} from '../../src/db/repos/workouts';
import { formatWorkoutDate } from '../../src/domain/history';
import { previousFor } from '../../src/domain/prefill';
import { DialSheet } from '../../src/dial/DialSheet';
import { groupLabels } from '../../src/domain/supersetGroups';
import type { SetField, SetType, SetValues, Unit } from '../../src/domain/types';
import { formatDuration, formatWeight } from '../../src/domain/units';
import { useTheme } from '../../src/theme/ThemeProvider';
import { ActionMenu, type MenuAction } from '../../src/ui/ActionMenu';
import { Backdrop } from '../../src/ui/Backdrop';
import { ChromeText } from '../../src/ui/ChromeText';
import { Glass } from '../../src/ui/Glass';
import { GlossButton } from '../../src/ui/GlossButton';
import { Mono } from '../../src/ui/Mono';
import { StatTile } from '../../src/ui/StatTile';
import { goBack } from '../../src/navigation/goBack';

/**
 * A finished workout. Read-only until EDIT, which allows changing set values and set types and
 * removing sets through the dial. Nothing is added and no set is toggled. Missing workouts show a not-found state.
 */
export default function WorkoutDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const insets = useSafeAreaInsets();
  const { color, font } = useTheme();
  const settings = useMemo(() => getSettings(db), [db]);
  const unit: Unit = settings.unit;

  const [workout, setWorkout] = useState<Workout | null>(null);
  const [coachNote, setCoachNote] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editing, setEditing] = useState<{ setId: string; field: SetField } | null>(null);
  // Kept after the sheet closes so it can slide out with its data, as on the live screen.
  const [dialOpen, setDialOpen] = useState(false);
  const [dialPrev, setDialPrev] = useState<SetValues | null>(null);
  const [menu, setMenu] = useState<{ title: string; actions: MenuAction[] } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  // Only a finished workout is shown here. An active or deleted one counts as not found.
  const reload = useCallback(() => {
    const found = id ? getWorkout(db, id) : null;
    setWorkout(found && found.finishedAt !== null ? found : null);
    setCoachNote(id ? getCoachNote(db, id) : null);
  }, [db, id]);

  useFocusEffect(reload);

  if (!workout) {
    return (
      <Backdrop>
        <View style={[styles.center, { paddingTop: insets.top + 24 }]}>
          <Text style={{ fontFamily: font.ui, color: color.textDim, marginBottom: 16 }}>Workout not found.</Text>
          <GlossButton label="Back" variant="ghost" onPress={() => goBack()} testID="detail-back" />
        </View>
      </Backdrop>
    );
  }

  const stats = workoutStats(workout);
  const letters = groupLabels(workout.exercises);
  const unitLabel = unit === 'lb' ? 'LB' : 'KG';
  const durationSec = ((workout.finishedAt ?? workout.startedAt) - workout.startedAt) / 1000;
  const dialTarget = editing ? findSet(workout, editing.setId) : null;

  /** Applies a repo edit, then reloads the workout so PR badges and stats show the new values. */
  const change = (fn: () => void) => {
    fn();
    reload();
  };

  const pressField = (setId: string, field: SetField) => {
    const target = findSet(workout, setId);
    setEditing({ setId, field });
    setDialPrev(
      target
        ? previousFor(
            target.owner.sets,
            target.owner.sets.findIndex((s) => s.id === setId),
            previousSessionSets(db, target.owner.exercise.id, workout.id),
          )
        : null,
    );
    setDialOpen(true);
  };

  const openSetMenu = (set: WSet) => {
    const changeType = (setType: SetType, label: string): MenuAction => ({
      label,
      onPress: () => change(() => editFinishedSet(db, set.id, { setType })),
    });
    setMenu({
      title: 'SET',
      actions: [
        changeType('warmup', 'Warm-up'),
        changeType('drop', 'Drop'),
        changeType('failure', 'Failure'),
        changeType('normal', 'Normal'),
        { label: 'Delete', destructive: true, onPress: () => change(() => removeSet(db, set.id)) },
      ],
    });
  };

  const leaveEditMode = () => {
    setDialOpen(false);
    setEditMode(false);
  };

  return (
    <Backdrop>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 40 }]}
      >
        <View style={styles.header}>
          <GlossButton label="Back" variant="ghost" onPress={() => goBack()} testID="detail-back" />
          {editMode ? (
            <GlossButton label="Done" onPress={leaveEditMode} testID="detail-done" />
          ) : (
            <GlossButton label="Edit" variant="ghost" onPress={() => setEditMode(true)} testID="detail-edit" />
          )}
        </View>

        <ChromeText size={40}>{workout.name}</ChromeText>
        <Mono style={{ fontSize: 11, color: color.textDim, marginTop: 4 }}>
          {`${formatWorkoutDate(workout.startedAt)} · ${formatDuration(durationSec)}`}
        </Mono>

        <View style={styles.tiles}>
          <StatTile label="VOLUME" value={formatWeight(stats.volumeKg, unit)} unitLabel={unitLabel} />
          <StatTile label="SETS" value={String(stats.sets)} />
          <StatTile label="PRS" value={String(stats.prs)} />
        </View>

        {coachNote ? (
          <Glass style={styles.coach} testID="detail-coach-note">
            <Mono style={{ fontSize: 10, color: color.textDim, marginBottom: 4 }}>COACH</Mono>
            <Text style={{ fontFamily: font.ui, fontSize: 13.5, lineHeight: 19, color: color.text }}>{coachNote}</Text>
          </Glass>
        ) : null}

        {workout.exercises.map((wex, i) => (
          <ExerciseBlock
            key={wex.id}
            wex={wex}
            unit={unit}
            workoutId={workout.id}
            supersetLetter={wex.supersetGroup ? (letters.get(wex.supersetGroup) ?? null) : null}
            editable={editMode}
            editing={dialOpen ? editing : null}
            onPressField={pressField}
            onLongPressSet={openSetMenu}
          />
        ))}

        <View style={styles.footer}>
          <GlossButton
            label="Delete workout"
            variant="ghost"
            onPress={() => setDeleteOpen(true)}
            testID="detail-delete"
          />
        </View>
      </ScrollView>

      <ActionMenu
        visible={menu !== null}
        title={menu?.title ?? ''}
        actions={menu?.actions ?? []}
        onClose={() => setMenu(null)}
        testID="detail-menu"
      />

      <ActionMenu
        visible={deleteOpen}
        title="DELETE WORKOUT?"
        actions={[
          {
            label: 'Delete',
            destructive: true,
            onPress: () => {
              deleteWorkout(db, workout.id);
              goBack();
            },
          },
        ]}
        onClose={() => setDeleteOpen(false)}
        testID="detail-delete-menu"
      />

      {dialTarget && editing ? (
        <DialSheet
          visible={dialOpen}
          exerciseType={dialTarget.owner.exercise.type}
          exerciseName={dialTarget.owner.exercise.name}
          equipment={dialTarget.owner.exercise.equipment}
          setNumber={dialTarget.owner.sets.findIndex((x) => x.id === dialTarget.set.id) + 1}
          unit={unit}
          initialField={editing.field}
          set={dialTarget.set}
          prev={dialPrev}
          plateStepKg={settings.plateStepKg}
          haptics={settings.haptics}
          onChange={(patch) => change(() => editFinishedSet(db, dialTarget.set.id, patch))}
          onSelectField={(next) => setEditing({ setId: editing.setId, field: next })}
          // A finished workout has nothing to log: LOG just closes the sheet.
          onLog={() => setDialOpen(false)}
          onClose={() => setDialOpen(false)}
        />
      ) : null}
    </Backdrop>
  );
}

function findSet(w: Workout, setId: string): { owner: WExercise; set: WSet } | null {
  for (const owner of w.exercises) {
    const set = owner.sets.find((s) => s.id === setId);
    if (set) return { owner, set };
  }
  return null;
}

const styles = StyleSheet.create({
  coach: { padding: 12, marginTop: 12 },
  center: {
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
  tiles: {
    flexDirection: 'row',
    gap: 8,
    marginVertical: 14,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 4,
  },
});
