import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDb } from '../db/DbProvider';
import { saveRoutine, type Routine } from '../db/repos/routines';
import { goBack } from '../navigation/goBack';
import { useTheme } from '../theme/ThemeProvider';
import { ActionMenu, type MenuAction } from '../ui/ActionMenu';
import { Backdrop } from '../ui/Backdrop';
import { GlossButton } from '../ui/GlossButton';

export interface FinishSummary {
  draft: Omit<Routine, 'id' | 'position'>;
  routineId: string | null;
  routineName: string | null;
}

export interface WorkoutSummaryProps {
  summary: FinishSummary;
  open: boolean;
  coachNote: string | null;
  onResolve: () => void;
  onClose: () => void;
}

/** Post-workout summary menu offering to update the linked routine or save the plan as a new one. */
export function WorkoutSummary({ summary, open, coachNote, onResolve, onClose }: WorkoutSummaryProps) {
  const db = useDb();
  const insets = useSafeAreaInsets();
  const { color, font } = useTheme();
  const [error, setError] = useState<string | null>(null);
  // Set while a save-as-routine runs, so a double tap saves once.
  const savingRef = useRef(false);

  const persistRoutine = (updateExisting: boolean) => {
    if (savingRef.current) return;
    savingRef.current = true;
    onResolve();
    try {
      if (updateExisting && summary.routineId) {
        saveRoutine(db, {
          ...summary.draft,
          id: summary.routineId,
          name: summary.routineName ?? summary.draft.name,
        });
      } else {
        saveRoutine(db, summary.draft);
      }
    } catch (e) {
      // Stay on screen with the error. The Back button below leaves.
      savingRef.current = false;
      setError(`Could not save the routine: ${e instanceof Error ? e.message : 'unknown error'}`);
      return;
    }
    goBack();
  };

  const doneAction: MenuAction = {
    label: 'Done',
    onPress: () => {
      onResolve();
      goBack();
    },
  };

  const actions: MenuAction[] = summary.routineId
    ? [
        { label: `Update "${summary.routineName ?? summary.draft.name}"`, onPress: () => persistRoutine(true) },
        { label: 'Save as new routine', onPress: () => persistRoutine(false) },
        doneAction,
      ]
    : [{ label: 'Save as routine', onPress: () => persistRoutine(false) }, doneAction];

  return (
    <Backdrop>
      {error ? (
        <View style={[styles.empty, { paddingTop: insets.top + 24 }]}>
          <Text style={{ fontFamily: font.ui, color: color.text, marginBottom: 16 }}>{error}</Text>
          <GlossButton label="Back" variant="ghost" onPress={() => goBack()} testID="workout-back" />
        </View>
      ) : null}
      <ActionMenu
        visible={open}
        title="WORKOUT DONE"
        message={coachNote ?? undefined}
        testID="finish-summary"
        actions={actions}
        onClose={onClose}
      />
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  empty: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
  },
});
