import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExerciseBlock } from '../src/components/ExerciseBlock';
import { UndoToast } from '../src/components/UndoToast';
import { deletedSetLabel } from '../src/domain/swipeDelete';
import { useDb } from '../src/db/DbProvider';
import { getSettings } from '../src/db/repos/settings';
import {
  addExercise,
  addSet,
  completeSet,
  discardWorkout,
  finishWorkout,
  getWorkout,
  lastSessionSets,
  removeExercise,
  removeSet,
  restoreSet,
  setSuperset,
  uncompleteSet,
  updateSet,
  workoutStats,
  type SetSnapshot,
  type WExercise,
  type WSet,
} from '../src/db/repos/workouts';
import { getRoutine, routineDraft, saveRoutine } from '../src/db/repos/routines';
import { requestCoachNote } from '../src/ai/coachNote';
import { localDay } from '../src/ai/agent';
import { serverTransport } from '../src/ai/useCoach';
import { isPrMoment } from '../src/domain/prMoment';
import { TYPE_CONFIG } from '../src/domain/exerciseTypes';
import { dialStart, previousFor, quickLogFill } from '../src/domain/prefill';
import { sameAsLastPatch } from '../src/domain/sameAsLast';
import { DialSheet } from '../src/dial/DialSheet';
import { nextFocus, shouldStartRest, type Focus } from '../src/domain/supersetFlow';
import { groupLabels, nextGroupLetter } from '../src/domain/supersetGroups';
import { formatDuration, formatWeight } from '../src/domain/units';
import type { SetField, SetType, SetValues, Unit } from '../src/domain/types';
import { usePickStore } from '../src/exercises/pickStore';
import { useTheme } from '../src/theme/ThemeProvider';
import { ActionMenu, type MenuAction } from '../src/ui/ActionMenu';
import { SlideToFinish } from '../src/ui/SlideToFinish';
import { Backdrop } from '../src/ui/Backdrop';
import { ChromeText } from '../src/ui/ChromeText';
import { StatTile } from '../src/ui/StatTile';
import { GlossButton } from '../src/ui/GlossButton';
import { RecChip } from '../src/ui/RecChip';
import { useWorkout } from '../src/workout/store';
import { useRest } from '../src/workout/restStore';
import { RestBar, type NextCard } from '../src/dial/RestDial';
import { restRemaining } from '../src/domain/restTimer';
import { goBack } from '../src/navigation/goBack';
import { useAccount } from '../src/sync/useAccount';
import { WorkoutSummary, type FinishSummary } from '../src/components/WorkoutSummary';
import { findSet, flowOf, restSecFor, setLabel } from '../src/workout/helpers';

export interface WorkoutScreenProps {
  /** Task 11 opens the radial dial on this field. Called after the screen records the selection. */
  onPressField?(setId: string, field: SetField): void;
  /**
   * Called after a set is completed. `next` is the set to focus (null when nothing is left).
   * `startRest` says whether the rest timer should start (Task 12).
   */
  onSetCompleted?(next: Focus | null, startRest: boolean): void;
}

/** The live gym screen: header with elapsed time and the slide-to-finish pill, stat tiles, then one block per exercise. */
export function WorkoutScreen({ onPressField, onSetCompleted }: WorkoutScreenProps = {}) {
  const db = useDb();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { color, font } = useTheme();
  const workout = useWorkout((state) => state.workout);
  const act = useWorkout((state) => state.act);
  const setFocus = useWorkout((state) => state.setFocus);
  const takePick = usePickStore((state) => state.takePick);
  const settings = useMemo(() => getSettings(db), [db]);
  const unit: Unit = settings.unit;
  const restEndsAt = useRest((state) => state.endsAt);
  const restTotal = useRest((state) => state.totalSec);
  const focus = useWorkout((state) => state.focus);

  const [editing, setEditing] = useState<{ setId: string; field: SetField } | null>(null);
  // The target stays set after the sheet closes, so the sheet still has its data while it slides out.
  const [dialOpen, setDialOpen] = useState(false);
  const [dialPrev, setDialPrev] = useState<SetValues | null>(null);
  const [menu, setMenu] = useState<{ title: string; actions: MenuAction[]; message?: string; cancelLabel?: string } | null>(null);
  // Per-set PR-moment token. Only ever grows, so a row keeps its value when another set earns the next moment.
  const [prMoments, setPrMoments] = useState<Record<string, number>>({});
  const [restBarHeight, setRestBarHeight] = useState(0);
  // Bumped when a set starts a rest, so the new rest gets its own bar (the old one sinks as the new one rises).
  const [restKey, setRestKey] = useState(0);
  // The last swiped-away set, kept in memory only for the undo toast. `key` makes a new delete replace the toast.
  const [undo, setUndo] = useState<{ snap: SetSnapshot; label: string; key: number } | null>(null);
  // Set when a workout is finished: the summary offers to update its routine or save its plan (taken before finish) as a routine.
  const [summary, setSummary] = useState<FinishSummary | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  // The coach's comment on the finished session. Stays null offline, signed out or on any failure.
  const [coachNote, setCoachNote] = useState<string | null>(null);
  // True once the summary has navigated away or stays on an error. Stops the close-to-leave effect below.
  const summaryResolved = useRef(false);

  // Dismissing the summary without choosing an option leaves the screen. Choosing one navigates itself,
  // after its work: ActionMenu calls onClose before the action, so onClose must not navigate.
  useEffect(() => {
    if (summary && !summaryOpen && !summaryResolved.current) {
      summaryResolved.current = true;
      goBack();
    }
  }, [summary, summaryOpen, router]);

  // Restores a rest timer that was running when the app was last closed.
  useEffect(() => {
    useRest.getState().hydrate(db, Date.now(), useWorkout.getState().workout !== null);
  }, [db]);

  // Exercises chosen on the library screen (mode=pick) are added when this screen regains focus.
  useFocusEffect(
    useCallback(() => {
      // Check for an active workout first, so a pick is never taken and then dropped.
      const current = useWorkout.getState().workout;
      if (!current) return;
      const ids = takePick('workout');
      if (!ids) return;
      act(db, (database) => {
        for (const id of ids) addExercise(database, current.id, id);
      });
    }, [db, takePick, act]),
  );

  if (!workout && summary) {
    return (
      <WorkoutSummary
        summary={summary}
        open={summaryOpen}
        coachNote={coachNote}
        onResolve={() => {
          summaryResolved.current = true;
        }}
        onClose={() => setSummaryOpen(false)}
      />
    );
  }

  if (!workout) {
    return (
      <Backdrop>
        <View style={[styles.empty, { paddingTop: insets.top + 24 }]}>
          <Text style={{ fontFamily: font.ui, color: color.textDim, marginBottom: 16 }}>No workout in progress.</Text>
          <GlossButton label="Back" variant="ghost" onPress={() => goBack()} testID="workout-back" />
        </View>
      </Backdrop>
    );
  }

  const stats = workoutStats(workout);
  const letters = groupLabels(workout.exercises);
  const unitLabel = unit === 'lb' ? 'LB' : 'KG';

  /** Fills an empty field with where the dial should start, so the lifter nudges instead of spinning from 0. */
  const seedField = (setId: string, field: SetField) => {
    const target = findSet(useWorkout.getState().workout ?? workout, setId);
    if (!target || target.set.completed) return;
    const index = target.owner.sets.findIndex((set) => set.id === setId);
    const start = dialStart(field, target.owner.sets, index, lastSessionSets(db, target.owner.exercise.id, workout.id), target.owner.exercise);
    if (start !== null) act(db, (database) => updateSet(database, setId, { [field]: start } as Partial<SetValues>));
  };

  const pressField = (setId: string, field: SetField) => {
    const target = findSet(workout, setId);
    seedField(setId, field);
    setEditing({ setId, field });
    setDialPrev(
      target
        ? previousFor(
            target.owner.sets,
            target.owner.sets.findIndex((set) => set.id === setId),
            lastSessionSets(db, target.owner.exercise.id, workout.id),
          )
        : null,
    );
    setDialOpen(true);
    onPressField?.(setId, field);
  };

  /** Completes a set, focuses the next one and reports whether the rest timer should start. */
  const completeSetFlow = (owner: WExercise, setId: string) => {
    const flow = flowOf(workout);
    const restDone = restEndsAt !== null && restEndsAt <= Date.now();
    const justCompleted: Focus = { exerciseId: owner.id, setId };
    const before = findSet(workout, setId)?.set ?? null;
    act(db, (database) => completeSet(database, setId, Date.now()));
    const after = findSet(useWorkout.getState().workout ?? workout, setId)?.set ?? null;
    if (isPrMoment(before, after)) {
      setPrMoments((moments) => ({ ...moments, [setId]: (moments[setId] ?? 0) + 1 }));
      if (settings.haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => undefined);
    }
    const next = nextFocus(flow, justCompleted);
    setFocus(next);
    const startRest = shouldStartRest(flow, justCompleted);
    // Any tick dismisses a done rest (GO). A new rest, if any, replaces it below.
    if (restDone) useRest.getState().acknowledge(db);
    if (startRest) {
      setRestKey((key) => key + 1);
      const nextTarget = next ? findSet(workout, next.setId) : null;
      const nextLabel = nextTarget ? setLabel(nextTarget.owner.exercise.name, nextTarget.set, unit) : null;
      useRest.getState().start(db, restSecFor(owner, settings.defaultRestSec), Date.now(), nextLabel);
    }
    onSetCompleted?.(next, startRest);
  };

  const toggleSet = (setId: string) => {
    const target = findSet(workout, setId);
    if (!target) return;
    if (target.set.completed) {
      act(db, (database) => uncompleteSet(database, setId));
      return;
    }
    // One tap logs "same as last time": empty fields take the values the lifter last used.
    const index = target.owner.sets.findIndex((set) => set.id === setId);
    const fill = quickLogFill(
      TYPE_CONFIG[target.owner.exercise.type].fields,
      target.owner.sets,
      index,
      lastSessionSets(db, target.owner.exercise.id, workout.id),
      target.owner.exercise,
    );
    if (Object.keys(fill).length > 0) act(db, (database) => updateSet(database, setId, fill));
    completeSetFlow(target.owner, setId);
  };

  const swipeDeleteSet = (set: WSet) => {
    let snap: SetSnapshot;
    try {
      snap = act(db, (database) => removeSet(database, set.id));
    } catch {
      return;
    }
    setUndo((prev) => ({ snap, label: deletedSetLabel(snap.setType, snap.position), key: (prev?.key ?? 0) + 1 }));
  };

  const undoDelete = () => {
    const current = undo;
    setUndo(null);
    if (!current) return;
    // Nothing to restore into once the workout is finished or discarded.
    if (useWorkout.getState().workout?.id !== current.snap.workoutId) return;
    try {
      act(db, (database) => restoreSet(database, current.snap));
    } catch {
      // The exercise was removed meanwhile: the toast is already hidden, nothing else to do.
    }
  };

  const dialTarget = editing ? findSet(workout, editing.setId) : null;

  const openSetMenu = (set: WSet) => {
    const changeType = (setType: SetType, label: string): MenuAction => ({
      label,
      onPress: () => act(db, (database) => updateSet(database, set.id, { setType })),
    });
    setMenu({
      title: 'SET',
      actions: [
        changeType('warmup', 'Warm-up'),
        changeType('drop', 'Drop'),
        changeType('failure', 'Failure'),
        changeType('normal', 'Normal'),
        { label: 'Delete', destructive: true, onPress: () => act(db, (database) => removeSet(database, set.id)) },
      ],
    });
  };

  // setSuperset clears a group left with one member, so this needs no extra cleanup.
  const leaveSuperset = (workoutExercise: WExercise) => act(db, (database) => setSuperset(database, [workoutExercise.id], null));

  const confirmRemoveExercise = (workoutExercise: WExercise) => {
    setMenu({
      title: 'REMOVE EXERCISE?',
      message: `${workoutExercise.exercise.name} and its logged sets will be removed from this workout.`,
      cancelLabel: 'Keep',
      actions: [{ label: 'Remove', destructive: true, onPress: () => act(db, (database) => removeExercise(database, workoutExercise.id)) }],
    });
  };

  const openExerciseMenu = (workoutExercise: WExercise, index: number) => {
    const next = workout.exercises[index + 1];
    const actions: MenuAction[] = [];
    const alreadyTogether =
      next !== undefined && workoutExercise.supersetGroup !== null && workoutExercise.supersetGroup === next.supersetGroup;
    if (next && !alreadyTogether) {
      const group =
        workoutExercise.supersetGroup ?? next.supersetGroup ?? nextGroupLetter(workout.exercises.map((item) => item.supersetGroup));
      actions.push({
        label: 'Superset with next',
        onPress: () => act(db, (database) => setSuperset(database, [workoutExercise.id, next.id], group)),
      });
    }
    if (workoutExercise.supersetGroup) actions.push({ label: 'Remove from superset', onPress: () => leaveSuperset(workoutExercise) });
    actions.push({ label: 'Remove exercise', destructive: true, onPress: () => confirmRemoveExercise(workoutExercise) });
    setMenu({ title: workoutExercise.exercise.name.toUpperCase(), actions });
  };

  const doFinish = () => {
    const id = workout.id;
    const linked = workout.routineId ? getRoutine(db, workout.routineId) : null;
    // Taken before finish drops unlogged sets, so "Save as routine" / "Update routine" keeps the whole plan.
    const draft = routineDraft(workout, workout.name);
    act(db, (database) => finishWorkout(database, id, Date.now()));
    useRest.getState().skip(db);
    setFocus(null);
    // finishWorkout deletes a workout with nothing completed. Its plan can still be saved.
    const finished = getWorkout(db, id);
    if (!finished && draft.exercises.length === 0) {
      goBack();
      return;
    }
    if (finished) void useAccount.getState().syncNow(db);
    setSummary({ draft, routineId: linked?.id ?? null, routineName: linked?.name ?? null });
    setSummaryOpen(true);
    if (!finished) return;
    // Fire and forget: closing the summary never waits for the coach.
    if (useAccount.getState().status === 'signedIn') {
      void requestCoachNote(db, id, serverTransport, localDay(Date.now())).then(setCoachNote);
    }
  };

  const saveNewRoutineNow = () => {
    try {
      saveRoutine(db, routineDraft(workout, workout.name));
    } catch (error) {
      setMenu({ title: 'COULD NOT SAVE', message: error instanceof Error ? error.message : 'unknown error', actions: [] });
      return;
    }
    setMenu({ title: 'ROUTINE SAVED', message: `"${workout.name.trim() || 'Routine'}" is in your routines.`, cancelLabel: 'OK', actions: [] });
  };

  const updateLinkedRoutineNow = (linkedId: string, linkedName: string) => {
    try {
      saveRoutine(db, { ...routineDraft(workout, linkedName), id: linkedId });
    } catch (error) {
      setMenu({ title: 'COULD NOT UPDATE', message: error instanceof Error ? error.message : 'unknown error', actions: [] });
      return;
    }
    setMenu({ title: 'ROUTINE UPDATED', message: `"${linkedName}" has been updated with this workout's plan.`, cancelLabel: 'OK', actions: [] });
  };

  const saveAsRoutineNow = () => {
    const linked = workout.routineId ? getRoutine(db, workout.routineId) : null;
    if (linked) {
      setMenu({
        title: 'ROUTINE',
        message: `Update "${linked.name}" with the current exercises and sets, or save as a new routine.`,
        actions: [
          { label: `Update "${linked.name}"`, onPress: () => updateLinkedRoutineNow(linked.id, linked.name) },
          { label: 'Save as new routine', onPress: saveNewRoutineNow },
        ],
      });
      return;
    }
    saveNewRoutineNow();
  };

  const discard = () => {
    setMenu({
      title: 'DISCARD WORKOUT?',
      message: 'This deletes the workout and every set logged in it. It cannot be undone.',
      cancelLabel: 'Keep',
      actions: [
        {
          label: 'Discard',
          destructive: true,
          onPress: () => {
            const id = workout.id;
            act(db, (database) => discardWorkout(database, id));
            useRest.getState().skip(db);
            setFocus(null);
            goBack();
          },
        },
      ],
    });
  };

  // Unlogged sets are dropped on finish; the slider's label says how many, in place of a confirm.
  const unlogged = workout.exercises.reduce(
    (count, workoutExercise) => count + workoutExercise.sets.filter((set) => !set.completed).length,
    0,
  );

  const focused = focus ? findSet(workout, focus.setId) : null;
  const nextCard: NextCard | null = focused
    ? {
        ordinal: focused.owner.sets.indexOf(focused.set) + 1,
        total: focused.owner.sets.length,
        title: setLabel(focused.owner.exercise.name, focused.set, unit),
      }
    : null;

  return (
    <Backdrop>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 40 + (restEndsAt !== null ? restBarHeight + 24 : 0) },
        ]}
      >
        <View style={styles.header}>
          <ElapsedRecChip startedAt={workout.startedAt} />
          <SlideToFinish unlogged={unlogged} haptics={settings.haptics} onComplete={doFinish} testID="workout-finish" />
        </View>

        <ChromeText size={44}>{workout.name}</ChromeText>

        <View style={styles.tiles}>
          <StatTile label="VOLUME" value={formatWeight(stats.volumeKg, unit)} unitLabel={unitLabel} />
          <StatTile label="SETS" value={String(stats.sets)} />
          <StatTile label="PRS" value={String(stats.prs)} />
        </View>

        {workout.exercises.map((workoutExercise, index) => (
          <ExerciseBlock
            key={workoutExercise.id}
            wex={workoutExercise}
            unit={unit}
            workoutId={workout.id}
            supersetLetter={workoutExercise.supersetGroup ? (letters.get(workoutExercise.supersetGroup) ?? null) : null}
            editing={dialOpen ? editing : null}
            onPressField={pressField}
            onToggle={toggleSet}
            onRulerCommit={(setId, patch) => act(db, (database) => updateSet(database, setId, patch))}
            haptics={settings.haptics}
            plateStepKg={settings.plateStepKg}
            prMoments={prMoments}
            onLongPressSet={openSetMenu}
            onSwipeDeleteSet={swipeDeleteSet}
            onLongPressName={() => openExerciseMenu(workoutExercise, index)}
            onAddSet={() => act(db, (database) => addSet(database, workoutExercise.id))}
          />
        ))}

        <View style={styles.footer}>
          <GlossButton
            label="+ Add exercise"
            variant="ghost"
            onPress={() => router.push('/exercises?mode=pick&target=workout')}
            testID="add-exercise"
          />
          <GlossButton
            label={workout.routineId ? 'Update routine' : 'Save as routine'}
            variant="ghost"
            onPress={saveAsRoutineNow}
            testID="workout-save-routine"
          />
          <GlossButton label="Discard" variant="ghost" onPress={discard} testID="workout-discard" />
        </View>
      </ScrollView>

      {restEndsAt !== null ? (
        <TickingRestBar
          key={restKey}
          totalSec={restTotal}
          endsAt={restEndsAt}
          haptics={settings.haptics}
          onHeightChange={setRestBarHeight}
          next={nextCard}
          onAdjust={(delta) => useRest.getState().adjust(db, delta, Date.now())}
          onSkip={() => useRest.getState().skip(db)}
          onAcknowledge={() => useRest.getState().acknowledge(db)}
        />
      ) : null}

      {undo ? (
        <UndoToast
          key={undo.key}
          label={undo.label}
          bottom={insets.bottom + 12 + (restEndsAt !== null ? restBarHeight + 8 : 0)}
          onUndo={undoDelete}
          onExpire={() => setUndo((prev) => (prev && prev.key === undo.key ? null : prev))}
        />
      ) : null}

      <ActionMenu
        visible={menu !== null}
        title={menu?.title ?? ''}
        actions={menu?.actions ?? []}
        message={menu?.message}
        cancelLabel={menu?.cancelLabel}
        onClose={() => setMenu(null)}
        testID="workout-menu"
      />

      {dialTarget && editing ? (
        <DialSheet
          visible={dialOpen}
          exerciseType={dialTarget.owner.exercise.type}
          exerciseName={dialTarget.owner.exercise.name}
          equipment={dialTarget.owner.exercise.equipment}
          setNumber={dialTarget.owner.sets.findIndex((set) => set.id === dialTarget.set.id) + 1}
          unit={unit}
          initialField={editing.field}
          set={dialTarget.set}
          prev={dialPrev}
          plateStepKg={settings.plateStepKg}
          samePatch={sameAsLastPatch(
            TYPE_CONFIG[dialTarget.owner.exercise.type].fields,
            dialTarget.owner.sets,
            dialTarget.owner.sets.findIndex((set) => set.id === dialTarget.set.id),
            dialPrev,
          )}
          haptics={settings.haptics}
          onChange={(patch) => act(db, (database) => updateSet(database, dialTarget.set.id, patch))}
          onSelectField={(nextField) => {
            seedField(editing.setId, nextField);
            setEditing({ setId: editing.setId, field: nextField });
          }}
          onClose={() => setDialOpen(false)}
        />
      ) : null}
    </Backdrop>
  );
}

export default function WorkoutRoute() {
  return <WorkoutScreen />;
}

function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Isolated 1Hz clock so the elapsed timer never re-renders the workout list. */
function ElapsedRecChip({ startedAt }: { startedAt: number }) {
  const now = useNow();
  const elapsedSec = Math.max(0, (now - startedAt) / 1000);
  return <RecChip testID="workout-elapsed" label={`REC ${formatDuration(elapsedSec)}`} />;
}

/** Isolated 1Hz ticker for RestBar; only mounted while a rest timer is active. */
function TickingRestBar(props: Omit<React.ComponentProps<typeof RestBar>, 'now' | 'remainingSec'>) {
  const now = useNow();
  return <RestBar {...props} now={now} remainingSec={restRemaining(props.endsAt, now)} />;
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
    marginBottom: 16,
  },
  tiles: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    marginBottom: 16,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
});
