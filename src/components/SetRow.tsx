import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import type { WSet } from "../db/repos/workouts";
import { TYPE_CONFIG } from "../domain/exerciseTypes";
import { fieldLabel, formatFieldValue, formatPrev } from "../domain/setDisplay";
import { dialScale } from "../domain/dialScale";
import { toDisplay, toStorage } from "../domain/fieldUnits";
import { rulerStart } from "../domain/rowRuler";
import type { ExerciseType, SetField, SetValues, Unit } from "../domain/types";
import { formatDuration } from "../domain/units";
import { RulerCell } from "./RulerCell";
import { useTheme } from "../theme/ThemeProvider";
import { shouldPlayMoment } from "../domain/prMoment";
import { chipIn, rowOut } from "../exercises/motion";
import { CheckBox } from "../ui/CheckBox";
import { LIQUID_EASE, LIQUID_MS } from "../ui/liquid";
import { Sheen } from "../ui/Sheen";

const DONE_FADE_MS = 200;

export interface SetRowProps {
   set: WSet;
   exerciseType: ExerciseType;
   unit: Unit;
   prev: SetValues | null;
   /** The field waiting for an edit (the dial opens on it in Task 11). Outlined in the signal colour. */
   editingField?: SetField | null;
   /** Each handler is optional. A missing one makes that control read-only: no press, no checkbox, no long-press. */
   onPressField?(field: SetField): void;
   onToggle?(): void;
   onLongPress?(): void;
   /** A token: each change to a value above 0 plays the PR moment once on this row. */
   prMoment?: number;
   /** False on the first render of the list, so rows already on screen don't rise in. */
   animateEntry?: boolean;
   /** True on the next set after a done one: its number cells get the pop-out ruler. */
   rulerEnabled?: boolean;
   /** The ruler released on a new value. The patch is in storage units. */
   onRulerCommit?(patch: Partial<SetValues>): void;
   haptics?: boolean;
   plateStepKg?: number;
}

/** Trims to two decimals so 82.5 shows as 82.5 and 80 as 80. */
function trimNumber(v: number): string {
   return String(Math.round(v * 100) / 100);
}

const SET_TYPE_LETTER = { warmup: "W", drop: "D", failure: "F" } as const;

/** One set. Columns follow TYPE_CONFIG for the exercise type. */
export function SetRow({
   set,
   exerciseType,
   unit,
   prev,
   editingField = null,
   onPressField,
   onToggle,
   onLongPress,
   prMoment = 0,
   animateEntry = true,
   rulerEnabled = false,
   onRulerCommit,
   haptics = true,
   plateStepKg,
}: SetRowProps) {
   const ruler = rulerEnabled && !!onRulerCommit && !set.completed;
   const { color, font, radius } = useTheme();
   const fields = TYPE_CONFIG[exerciseType].fields;
   const numberLabel = set.setType === "normal" ? String(set.position + 1) : SET_TYPE_LETTER[set.setType];
   const active = editingField !== null;
   const doneOpacity = useSharedValue(set.completed ? 1 : 0);
   useEffect(() => {
      doneOpacity.value = withTiming(set.completed ? 1 : 0, { duration: DONE_FADE_MS, easing: LIQUID_EASE });
   }, [set.completed, doneOpacity]);
   const doneStyle = useAnimatedStyle(() => ({ opacity: doneOpacity.value }));
   // The last token this row has seen. A badge that remounts later with an old token shows statically.
   const [seenMoment, setSeenMoment] = useState(prMoment);
   useEffect(() => {
      const t = setTimeout(() => setSeenMoment(prMoment), 0);
      return () => clearTimeout(t);
   }, [prMoment]);
   const body = { fontFamily: font.ui, fontSize: 13, fontVariant: ["tabular-nums" as const] };

   return (
      <Animated.View
         entering={animateEntry ? chipIn : undefined}
         exiting={rowOut}
         style={[
            styles.wrap,
            { borderRadius: radius.md },
            // The ruler pops out past the row, so an eligible row neither clips nor sits under later rows.
            ruler ? { overflow: "visible", zIndex: 10 } : null,
         ]}
      >
         <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip, { borderRadius: radius.md }]}>
            <Animated.View
               pointerEvents="none"
               style={[StyleSheet.absoluteFill, { backgroundColor: color.rowDone }, doneStyle]}
            />
         </View>
      <Pressable
         testID={`set-row-${set.id}`}
         onLongPress={onLongPress}
         delayLongPress={350}
         style={[
            styles.row,
            {
               borderWidth: 1,
               borderColor: active ? color.lineStrong : "transparent",
            },
         ]}
      >
         <Text
            style={[
               styles.num,
               { ...body, color: set.setType === "normal" ? color.textDim : color.text },
            ]}
         >
            {numberLabel}
         </Text>
         <Text style={[styles.prev, { ...body, fontSize: 12, color: color.textDim }]} numberOfLines={1}>
            {formatPrev(exerciseType, unit, prev)}
         </Text>
         {fields.map((field) => {
            const editing = editingField === field;
            const scale = dialScale(field, unit, plateStepKg);
            const fmt = field === "durationSec" ? formatDuration : trimNumber;
            const cell = (
               <Pressable
                  testID={`${set.id}-${field}`}
                  accessibilityLabel={fieldLabel(exerciseType, field)}
                  onPress={onPressField ? () => onPressField(field) : undefined}
                  disabled={!onPressField}
                  style={[
                     styles.cellFill,
                     {
                        borderRadius: radius.sm,
                        borderWidth: 1,
                        borderColor: editing ? color.signal : "transparent",
                     },
                  ]}
               >
                  <Text style={{ ...body, color: set[field] == null ? color.textDim : color.text }} numberOfLines={1}>
                     {formatFieldValue(field, set[field], unit)}
                  </Text>
               </Pressable>
            );
            const current = set[field];
            const last = prev?.[field] ?? null;
            return (
               <RulerCell
                  key={field}
                  style={styles.cell}
                  enabled={ruler}
                  value={rulerStart(
                     current == null ? null : toDisplay(field, current, unit),
                     last == null ? null : toDisplay(field, last, unit),
                     scale,
                  )}
                  scale={scale}
                  haptics={haptics}
                  format={fmt}
                  onCommit={(v) => onRulerCommit?.({ [field]: toStorage(field, v, unit) } as Partial<SetValues>)}
               >
                  {cell}
               </RulerCell>
            );
         })}
         <View style={styles.check}>
            {set.prs.length > 0 ? <PrBadge moment={prMoment} seen={seenMoment} /> : null}
            {onToggle ? <CheckBox checked={set.completed} onPress={onToggle} testID={`set-toggle-${set.id}`} /> : null}
         </View>
      </Pressable>
         <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip, { borderRadius: radius.md }]}>
            <Sheen trigger={prMoment} />
         </View>
      </Animated.View>
   );
}

/** With a moment, the badge rises in with the liquid appear, then a smaller sheen passes at 60% of it. */
function PrBadge({ moment, seen }: { moment: number; seen: number }) {
   const { color, font, radius } = useTheme();
   // Latched at mount so the badge sheen isn't cut off when the row marks the token seen.
   const [playing] = useState(() => shouldPlayMoment(moment, seen));
   return (
      <Animated.View
         entering={playing ? chipIn : undefined}
         style={[styles.pr, { borderColor: color.accent, borderRadius: radius.sm }]}
      >
         <Text style={{ fontFamily: font.mono, fontSize: 9, color: color.accent }}>PR</Text>
         {playing ? <Sheen trigger={moment} playOnMount delay={LIQUID_MS * 0.6} strength={0.7} /> : null}
      </Animated.View>
   );
}

const styles = StyleSheet.create({
   wrap: {
      marginHorizontal: -4,
      overflow: "hidden",
   },
   row: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 40,
      paddingVertical: 4,
      paddingHorizontal: 4,
      borderRadius: 10,
   },
   num: {
      width: 28,
      textAlign: "center",
   },
   prev: {
      width: 84,
      paddingHorizontal: 4,
   },
   clip: { overflow: "hidden" },
   cell: { flex: 1 },
   cellFill: {
      flex: 1,
      paddingVertical: 4,
      paddingHorizontal: 4,
      alignItems: "center",
   },
   check: {
      width: 56,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-end",
      gap: 8,
   },
   pr: {
      overflow: "hidden",
      borderWidth: 1,
      paddingHorizontal: 4,
      paddingVertical: 1,
   },
});
