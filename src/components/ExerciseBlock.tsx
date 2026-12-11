import React, { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useDb } from "../db/DbProvider";
import { previousSessionSets, type WExercise, type WSet } from "../db/repos/workouts";
import { TYPE_CONFIG } from "../domain/exerciseTypes";
import { rulerEligible } from "../domain/rowRuler";
import { previousFor } from "../domain/prefill";
import { fieldLabel } from "../domain/setDisplay";
import type { SetField, SetValues, Unit } from "../domain/types";
import { useTheme } from "../theme/ThemeProvider";
import { Glass } from "../ui/Glass";
import { GlossButton } from "../ui/GlossButton";
import { Mono } from "../ui/Mono";
import { SetRow } from "./SetRow";

export interface ExerciseBlockProps {
   wex: WExercise;
   unit: Unit;
   workoutId: string;
   /** Display letter of this exercise's superset group, or null when it is not in one. */
   supersetLetter: string | null;
   /**
    * False shows the values and PR badges only: no field presses, no toggle, no set or name long-press,
    * no add-set. Defaults to true (the live workout).
    */
   editable?: boolean;
   /** The field currently selected for editing, if any. */
   editing: { setId: string; field: SetField } | null;
   onPressField?(setId: string, field: SetField): void;
   /** Omit to hide the set checkboxes (a finished workout edits values only). */
   onToggle?(setId: string): void;
   onLongPressSet?(set: WSet): void;
   /** A set was swiped away. The row has already slid off; delete it (and offer undo). Omit to turn the swipe off. */
   onSwipeDeleteSet?(set: WSet): void;
   onLongPressName?(): void;
   /** Omit to hide the add-set button. */
   onAddSet?(): void;
   /** PR-moment token per set id; a changed value above 0 plays the moment on that row. */
   prMoments?: Record<string, number>;
   /** The pop-out ruler released on a new value. The patch is in storage units. */
   onRulerCommit?(setId: string, patch: Partial<SetValues>): void;
   haptics?: boolean;
   plateStepKg?: number;
}

/** One exercise: name, column headers, set rows and, when editable, the toggle and add-set. */
export const ExerciseBlock = React.memo(function ExerciseBlock({
   wex: workoutExercise,
   unit,
   workoutId,
   supersetLetter,
   editable = true,
   editing,
   onPressField,
   onToggle,
   onLongPressSet,
   onSwipeDeleteSet,
   onLongPressName,
   onAddSet,
   prMoments,
   onRulerCommit,
   haptics = true,
   plateStepKg,
}: ExerciseBlockProps) {
   const database = useDb();
   const { color, font } = useTheme();
   const exerciseType = workoutExercise.exercise.type;
   const fields = TYPE_CONFIG[exerciseType].fields;
   // Last session's sets for this exercise, matched to this exercise's rows by position.
   const previousSets = useMemo(
      () => previousSessionSets(database, workoutExercise.exercise.id, workoutId),
      [database, workoutExercise.exercise.id, workoutId],
   );

   // Rows already on screen at first render don't rise in; later ones do.
   const [listReady, setListReady] = useState(false);
   useEffect(() => {
      const timer = setTimeout(() => setListReady(true), 0);
      return () => clearTimeout(timer);
   }, []);

   const canUseRuler = editable && !!onRulerCommit && !!onToggle;
   const hasRuler = canUseRuler && workoutExercise.sets.some((_, index) => rulerEligible(workoutExercise.sets, index));
   const headerLabelStyle = [styles.headerLabel, { color: color.textDim }];

   return (
      <View style={[styles.wrap, hasRuler ? styles.lifted : null]}>
         {supersetLetter ? (
            <View testID={`superset-bracket-${workoutExercise.id}`} style={[styles.bracket, { backgroundColor: color.accent }]} />
         ) : null}
         <Glass style={[styles.card, hasRuler ? styles.cardOpen : null]}>
            <Pressable
               testID={`exercise-name-${workoutExercise.id}`}
               onLongPress={editable ? onLongPressName : undefined}
               delayLongPress={350}
               accessibilityRole="button"
               accessibilityLabel={`${workoutExercise.exercise.name} options`}
            >
               <Text style={[styles.name, { fontFamily: font.display, color: color.text }]}>{workoutExercise.exercise.name}</Text>
            </Pressable>
            {supersetLetter ? (
               <Mono style={{ fontSize: 10, color: color.accent, marginTop: 4 }}>{`SUPERSET:[${supersetLetter}]`}</Mono>
            ) : null}

            <View style={styles.headerRow}>
               <Mono style={[styles.headerNum, headerLabelStyle]}>SET</Mono>
               <Mono style={[styles.headerPrev, headerLabelStyle]}>PREV</Mono>
               {fields.map((field) => (
                  <Mono key={field} style={[styles.headerCell, headerLabelStyle]}>
                     {fieldLabel(exerciseType, field)}
                  </Mono>
               ))}
               <View style={styles.headerCheck} />
            </View>

            {workoutExercise.sets.map((set, index) => (
               <SetRow
                  key={set.id}
                  animateEntry={listReady}
                  prMoment={prMoments?.[set.id]}
                  set={set}
                  exerciseType={exerciseType}
                  unit={unit}
                  prev={previousFor(workoutExercise.sets, index, previousSets)}
                  editingField={editing?.setId === set.id ? editing.field : null}
                  onPressField={editable && onPressField ? (field) => onPressField(set.id, field) : undefined}
                  onToggle={editable && onToggle ? () => onToggle(set.id) : undefined}
                  rulerEnabled={canUseRuler && rulerEligible(workoutExercise.sets, index)}
                  onRulerCommit={onRulerCommit ? (patch) => onRulerCommit(set.id, patch) : undefined}
                  haptics={haptics}
                  plateStepKg={plateStepKg}
                  onSwipeDelete={editable && onSwipeDeleteSet ? () => onSwipeDeleteSet(set) : undefined}
                  onLongPress={editable && onLongPressSet ? () => onLongPressSet(set) : undefined}
               />
            ))}

            {editable && onAddSet ? (
               <View style={styles.addRow}>
                  <GlossButton label="+ Add set" variant="ghost" onPress={onAddSet} testID={`add-set-${workoutExercise.id}`} />
               </View>
            ) : null}
         </Glass>
      </View>
   );
});

const styles = StyleSheet.create({
   wrap: {
      flexDirection: "row",
      marginBottom: 12,
   },
   // The ruler pops out past the card, so the card does not clip and sits above later blocks.
   lifted: { zIndex: 10 },
   cardOpen: { overflow: "visible" },
   bracket: {
      width: 3,
      borderRadius: 2,
      marginRight: 8,
      marginVertical: 4,
   },
   card: {
      flex: 1,
      padding: 12,
   },
   name: {
      fontSize: 20,
      lineHeight: 24,
      textTransform: "uppercase",
   },
   headerRow: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: 8,
      marginBottom: 4,
   },
   headerLabel: {
      fontSize: 9,
      opacity: 0.8,
   },
   headerNum: {
      width: 28,
      textAlign: "center",
   },
   headerPrev: {
      width: 84,
      paddingHorizontal: 4,
   },
   headerCell: {
      flex: 1,
      textAlign: "center",
   },
   headerCheck: {
      width: 56,
   },
   addRow: {
      marginTop: 8,
   },
});
