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
  type Workout,
} from '../src/db/repos/workouts';
import { routineDraft, saveRoutine, type Routine } from '../src/db/repos/routines';
import { requestCoachNote } from '../src/ai/coachNote';
import { localDay } from '../src/ai/agent';
import { serverTransport } from '../src/ai/useCoach';
import { isPrMoment } from '../src/domain/prMoment';
import { TYPE_CONFIG } from '../src/domain/exerciseTypes';
import { dialStart, previousFor, quickLogFill } from '../src/domain/prefill';
import { sameAsLastPatch } from '../src/domain/sameAsLast';
import { DialSheet } from '../src/dial/DialSheet';
import { nextFocus, shouldStartRest, type Focus, type FlowExercise } from '../src/domain/supersetFlow';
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
  const workout = useWorkout((s) => s.workout);
  const act = useWorkout((s) => s.act);
  const setFocus = useWorkout((s) => s.setFocus);
  const takePick = usePickStore((s) => s.takePick);
  const settings = useMemo(() => getSettings(db), [db]);
  const unit: Unit = settings.unit;
  const restEndsAt = useRest((s) => s.endsAt);
  const restTotal = useRest((s) => s.totalSec);
  const focus = useWorkout((s) => s.focus);

  const [now, setNow] = useState(() => Date.now());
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
  // Set when a workout is finished: the summary offers to save its plan (taken before finish) as a routine.
  const [summary, setSummary] = useState<{ draft: Omit<Routine, 'id' | 'position'> } | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  // The coach's comment on the finished session. Stays null offline, signed out or on any failure.
  const [coachNote, setCoachNote] = useState<string | null>(null);
  // True once the summary has navigated away or stays on an error. Stops the close-to-leave effect below.
  const summaryResolved = useRef(false);
  // Set while a save-as-routine runs, so a double tap saves once.
  const savingRef = useRef(false);

  // Dismissing the summary without choosing an option leaves the screen. Choosing one navigates itself,
  // after its work: ActionMenu calls onClose before the action, so onClose must not navigate.
  useEffect(() => {
    if (summary && !summaryOpen && !summaryResolved.current) {
      summaryResolved.current = true;
      goBack();
    }
  }, [summary, summaryOpen, router]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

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
      act(db, (d) => {
        for (const id of ids) addExercise(d, current.id, id);
      });
    }, [db, takePick, act]),
  );

  if (!workout && summary) {
    // The workout is finished, so the store is empty. Only the summary menu (or its error) is shown.
    const saveAsRoutine = () => {
      if (savingRef.current) return;
      savingRef.current = true;
      summaryResolved.current = true;
      try {
        saveRoutine(db, summary.draft);
      } catch (e) {
        // Stay on screen with the error. The Back button below leaves.
        savingRef.current = false;
        setSummaryError(`Could not save the routine: ${e instanceof Error ? e.message : 'unknown error'}`);
        return;
      }
      goBack();
    };
    return (
      <Backdrop>
        {summaryError ? (
          <View style={[styles.empty, { paddingTop: insets.top + 24 }]}>
            <Text style={{ fontFamily: font.ui, color: color.text, marginBottom: 16 }}>{summaryError}</Text>
            <GlossButton label="Back" variant="ghost" onPress={() => goBack()} testID="workout-back" />
          </View>
        ) : null}
        <ActionMenu
          visible={summaryOpen}
          title="WORKOUT DONE"
          message={coachNote ?? undefined}
          testID="finish-summary"
          actions={[
            { label: 'Save as routine', onPress: saveAsRoutine },
            {
              label: 'Done',
              onPress: () => {
                summaryResolved.current = true;
                goBack();
              },
            },
          ]}
          onClose={() => setSummaryOpen(false)}
        />
      </Backdrop>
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
    const index = target.owner.sets.findIndex((s) => s.id === setId);
    const start = dialStart(field, target.owner.sets, index, lastSessionSets(db, target.owner.exercise.id, workout.id), target.owner.exercise);
    if (start !== null) act(db, (d) => updateSet(d, setId, { [field]: start } as Partial<SetValues>));
  };

  const pressField = (setId: string, field: SetField) => {
    const target = findSet(workout, setId);
    seedField(setId, field);
    setEditing({ setId, field });
    setDialPrev(
      target
        ? previousFor(
            target.owner.sets,
            target.owner.sets.findIndex((s) => s.id === setId),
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
    act(db, (d) => completeSet(d, setId, Date.now()));
    const after = findSet(useWorkout.getState().workout ?? workout, setId)?.set ?? null;
    if (isPrMoment(before, after)) {
      setPrMoments((m) => ({ ...m, [setId]: (m[setId] ?? 0) + 1 }));
      if (settings.haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => undefined);
    }
    const next = nextFocus(flow, justCompleted);
    setFocus(next);
    const startRest = shouldStartRest(flow, justCompleted);
    // Any tick dismisses a done rest (GO). A new rest, if any, replaces it below.
    if (restDone) useRest.getState().acknowledge(db);
    if (startRest) {
      setRestKey((k) => k + 1);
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
      act(db, (d) => uncompleteSet(d, setId));
      return;
    }
    // One tap logs "same as last time": empty fields take the values the lifter last used.
    const index = target.owner.sets.findIndex((s) => s.id === setId);
    const fill = quickLogFill(
      TYPE_CONFIG[target.owner.exercise.type].fields,
      target.owner.sets,
      index,
      lastSessionSets(db, target.owner.exercise.id, workout.id),
      target.owner.exercise,
    );
    if (Object.keys(fill).length > 0) act(db, (d) => updateSet(d, setId, fill));
    completeSetFlow(target.owner, setId);
  };

  const swipeDeleteSet = (set: WSet) => {
    let snap: SetSnapshot;
    try {
      snap = act(db, (d) => removeSet(d, set.id));
    } catch {
      return;
    }
    setUndo((u) => ({ snap, label: deletedSetLabel(snap.setType, snap.position), key: (u?.key ?? 0) + 1 }));
  };

  const undoDelete = () => {
    const current = undo;
    setUndo(null);
    if (!current) return;
    // Nothing to restore into once the workout is finished or discarded.
    if (useWorkout.getState().workout?.id !== current.snap.workoutId) return;
    try {
      act(db, (d) => restoreSet(d, current.snap));
    } catch {
      // The exercise was removed meanwhile: the toast is already hidden, nothing else to do.
    }
  };

  const dialTarget = editing ? findSet(workout, editing.setId) : null;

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

  // setSuperset clears a group left with one member, so this needs no extra cleanup.
  const leaveSuperset = (wex: WExercise) => act(db, (d) => setSuperset(d, [wex.id], null));

  const confirmRemoveExercise = (wex: WExercise) => {
    setMenu({
      title: 'REMOVE EXERCISE?',
      message: `${wex.exercise.name} and its logged sets will be removed from this workout.`,
      cancelLabel: 'Keep',
      actions: [{ label: 'Remove', destructive: true, onPress: () => act(db, (d) => removeExercise(d, wex.id)) }],
    });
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

  const doFinish = () => {
    const id = workout.id;
    // Taken before finish drops unlogged sets, so "Save as routine" keeps the whole plan.
    const draft = routineDraft(workout, workout.name);
    act(db, (d) => finishWorkout(d, id, Date.now()));
    useRest.getState().skip(db);
    setFocus(null);
    // finishWorkout deletes a workout with nothing completed. Its plan can still be saved.
    const finished = getWorkout(db, id);
    if (!finished && draft.exercises.length === 0) {
      goBack();
      return;
    }
    if (finished) void useAccount.getState().syncNow(db);
    setSummary({ draft });
    setSummaryOpen(true);
    if (!finished) return;
    // Fire and forget: closing the summary never waits for the coach.
    if (useAccount.getState().status === 'signedIn') {
      void requestCoachNote(db, id, serverTransport, localDay(Date.now())).then(setCoachNote);
    }
  };

  const saveAsRoutineNow = () => {
    try {
      saveRoutine(db, routineDraft(workout, workout.name));
    } catch (e) {
      setMenu({ title: 'COULD NOT SAVE', message: e instanceof Error ? e.message : 'unknown error', actions: [] });
      return;
    }
    setMenu({ title: 'ROUTINE SAVED', message: `"${workout.name.trim() || 'Routine'}" is in your routines.`, cancelLabel: 'OK', actions: [] });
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
            act(db, (d) => discardWorkout(d, id));
            useRest.getState().skip(db);
            setFocus(null);
            goBack();
          },
        },
      ],
    });
  };

  const elapsedSec = Math.max(0, (now - workout.startedAt) / 1000);
  // Unlogged sets are dropped on finish; the slider's label says how many, in place of a confirm.
  const unlogged = workout.exercises.reduce((n, wex) => n + wex.sets.filter((set) => !set.completed).length, 0);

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
          <RecChip testID="workout-elapsed" label={`REC ${formatDuration(elapsedSec)}`} />
          <SlideToFinish unlogged={unlogged} haptics={settings.haptics} onComplete={doFinish} testID="workout-finish" />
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
            editing={dialOpen ? editing : null}
            onPressField={pressField}
            onToggle={toggleSet}
            onRulerCommit={(setId, patch) => act(db, (d) => updateSet(d, setId, patch))}
            haptics={settings.haptics}
            plateStepKg={settings.plateStepKg}
            prMoments={prMoments}
            onLongPressSet={openSetMenu}
            onSwipeDeleteSet={swipeDeleteSet}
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
          <GlossButton label="Save as routine" variant="ghost" onPress={saveAsRoutineNow} testID="workout-save-routine" />
          <GlossButton label="Discard" variant="ghost" onPress={discard} testID="workout-discard" />
        </View>
      </ScrollView>

      {restEndsAt !== null ? (
        <RestBar
          key={restKey}
          remainingSec={restRemaining(restEndsAt, now)}
          totalSec={restTotal}
          endsAt={restEndsAt}
          now={now}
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
          onExpire={() => setUndo((u) => (u && u.key === undo.key ? null : u))}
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
          setNumber={dialTarget.owner.sets.findIndex((x) => x.id === dialTarget.set.id) + 1}
          unit={unit}
          initialField={editing.field}
          set={dialTarget.set}
          prev={dialPrev}
          plateStepKg={settings.plateStepKg}
          samePatch={sameAsLastPatch(
            TYPE_CONFIG[dialTarget.owner.exercise.type].fields,
            dialTarget.owner.sets,
            dialTarget.owner.sets.findIndex((x) => x.id === dialTarget.set.id),
            dialPrev,
          )}
          haptics={settings.haptics}
          onChange={(patch) => act(db, (d) => updateSet(d, dialTarget.set.id, patch))}
          onSelectField={(next) => {
            seedField(editing.setId, next);
            setEditing({ setId: editing.setId, field: next });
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

function findSet(w: Workout, setId: string): { owner: WExercise; set: WSet } | null {
  for (const owner of w.exercises) {
    const set = owner.sets.find((s) => s.id === setId);
    if (set) return { owner, set };
  }
  return null;
}

/** Rest length for a completed exercise: its workout override, then the exercise default, then the setting. */
function restSecFor(owner: WExercise, defaultRestSec: number): number {
  return owner.restSec ?? owner.exercise.restSec ?? defaultRestSec;
}

/** e.g. "Bench Press 82.5 kg × 8". Only the name when the set has no weight or reps. */
function setLabel(name: string, set: WSet, unit: Unit): string {
  if (set.kg == null || set.reps == null) return name;
  return `${name} ${formatWeight(set.kg, unit)} ${unit === 'lb' ? 'lb' : 'kg'} × ${set.reps}`;
}

function flowOf(w: Workout): FlowExercise[] {
  return w.exercises.map((e) => ({
    id: e.id,
    group: e.supersetGroup,
    sets: e.sets.map((s) => ({ id: s.id, completed: s.completed })),
  }));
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
