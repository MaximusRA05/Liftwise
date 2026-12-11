import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent, type TextStyle } from "react-native";
import * as Haptics from "expo-haptics";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
   interpolate,
   useAnimatedStyle,
   useSharedValue,
   withTiming,
   type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { isSwipeArmed, SWIPE_ARM_AT } from "../domain/swipeDelete";
import { Glass } from "../ui/Glass";
import { Metal } from "../ui/Metal";
import { Mono } from "../ui/Mono";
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
const SWIPE_OUT_MS = 240;
const PILL_WIDTH = 84;
const PILL_HEIGHT = 32;

interface SwipeState {
   translateX: SharedValue<number>;
   scaleY: SharedValue<number>;
   width: SharedValue<number>;
   armed: SharedValue<number>;
   dismissed: SharedValue<boolean>;
}

interface SwipeEvents {
   onArm: () => void;
   onDelete: () => void;
}

function measureWidth(swipe: SwipeState, width: number): void {
   swipe.width.value = width;
}

// Module-level so the React Compiler lint sees no shared-value writes inside the component.
function buildSwipe(swipe: SwipeState, events: SwipeEvents, enabled: boolean) {
   return Gesture.Pan()
      .enabled(enabled)
      .activeOffsetX([-12, 100000])
      .failOffsetY([-10, 10])
      .onUpdate((event) => {
         "worklet";
         if (swipe.dismissed.value) return;
         swipe.translateX.value = Math.min(0, Math.max(-swipe.width.value, event.translationX));
         const armed = isSwipeArmed(swipe.translateX.value, swipe.width.value, SWIPE_ARM_AT);
         if (armed === swipe.armed.value > 0.5) return;

         swipe.armed.value = withTiming(armed ? 1 : 0, { duration: 150, easing: LIQUID_EASE });
         if (armed) scheduleOnRN(events.onArm);
      })
      .onEnd(() => {
         "worklet";
         if (swipe.dismissed.value) return;
         if (isSwipeArmed(swipe.translateX.value, swipe.width.value, SWIPE_ARM_AT)) {
            swipe.dismissed.value = true;
            swipe.scaleY.value = withTiming(0.6, { duration: SWIPE_OUT_MS, easing: LIQUID_EASE });
            swipe.translateX.value = withTiming(
               -swipe.width.value,
               { duration: SWIPE_OUT_MS, easing: LIQUID_EASE },
               (finished) => {
                  if (finished) scheduleOnRN(events.onDelete);
               },
            );
            return;
         }

         swipe.armed.value = withTiming(0, { duration: 150, easing: LIQUID_EASE });
         swipe.translateX.value = withTiming(0, { duration: LIQUID_MS, easing: LIQUID_EASE });
      });
}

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
   /** Full swipe left past half the row: the row slides off, then this runs. Omit to turn the swipe off. */
   onSwipeDelete?(): void;
}

/** Trims to two decimals so 82.5 shows as 82.5 and 80 as 80. */
function trimNumber(value: number): string {
   return String(Math.round(value * 100) / 100);
}

const SET_TYPE_LETTER = { warmup: "W", drop: "D", failure: "F" } as const;

/** One set. Columns follow TYPE_CONFIG for the exercise type. */
export const SetRow = React.memo(function SetRow({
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
   onSwipeDelete,
}: SetRowProps) {
   const isRulerActive = rulerEnabled && !!onRulerCommit && !set.completed;
   const { color, font, radius } = useTheme();
   const fields = TYPE_CONFIG[exerciseType].fields;
   const numberLabel = set.setType === "normal" ? String(set.position + 1) : SET_TYPE_LETTER[set.setType];
   const isRowEditing = editingField !== null;
   const doneOpacity = useSharedValue(set.completed ? 1 : 0);
   useEffect(() => {
      doneOpacity.value = withTiming(set.completed ? 1 : 0, { duration: DONE_FADE_MS, easing: LIQUID_EASE });
   }, [set.completed, doneOpacity]);
   const doneStyle = useAnimatedStyle(() => ({ opacity: doneOpacity.value }));
   // The last token this row has seen. A badge that remounts later with an old token shows statically.
   const [seenMoment, setSeenMoment] = useState(prMoment);
   useEffect(() => {
      const timer = setTimeout(() => setSeenMoment(prMoment), 0);
      return () => clearTimeout(timer);
   }, [prMoment]);
   const bodyTextStyle: TextStyle = { fontFamily: font.ui, fontSize: 13, fontVariant: ["tabular-nums"] };

   const swipe: SwipeState = {
      translateX: useSharedValue(0),
      scaleY: useSharedValue(1),
      width: useSharedValue(0),
      armed: useSharedValue(0),
      dismissed: useSharedValue(false),
   };
   // The gesture only flips state (setters are stable); these effects read the latest props through a ref.
   const [armCount, setArmCount] = useState(0);
   const [deleteCount, setDeleteCount] = useState(0);
   const latestPropsRef = useRef({ haptics, onSwipeDelete });
   useEffect(() => {
      latestPropsRef.current = { haptics, onSwipeDelete };
   });
   useEffect(() => {
      if (armCount > 0 && latestPropsRef.current.haptics) {
         Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }
   }, [armCount]);
   useEffect(() => {
      if (deleteCount > 0) latestPropsRef.current.onSwipeDelete?.();
   }, [deleteCount]);

   const swipeEnabled = !!onSwipeDelete;
   const panGesture = useMemo(
      () =>
         buildSwipe(
            swipe,
            {
               onArm: () => setArmCount((count) => count + 1),
               onDelete: () => setDeleteCount((count) => count + 1),
            },
            swipeEnabled,
         ),
      // Shared values are stable for the component's life; the gesture is rebuilt only when the swipe toggles.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [swipeEnabled],
   );
   const slideStyle = useAnimatedStyle(() => ({
      transform: [{ translateX: swipe.translateX.value }, { scaleY: swipe.scaleY.value }],
   }));
   const onWrapLayout = (event: LayoutChangeEvent) => {
      measureWidth(swipe, event.nativeEvent.layout.width);
   };

   return (
      <Animated.View
         entering={animateEntry ? chipIn : undefined}
         exiting={rowOut}
         onLayout={swipeEnabled ? onWrapLayout : undefined}
         style={[
            styles.wrap,
            { borderRadius: radius.md },
            // The ruler pops out past the row, so an eligible row neither clips nor sits under later rows.
            isRulerActive ? { overflow: "visible", zIndex: 10 } : null,
         ]}
      >
         {swipeEnabled ? <SwipeDeleteBackdrop swipe={swipe} /> : null}
         <GestureDetector gesture={panGesture}>
            <Animated.View style={slideStyle}>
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
                        borderColor: isRowEditing ? color.lineStrong : "transparent",
                     },
                  ]}
               >
                  <Text
                     style={[
                        styles.num,
                        bodyTextStyle,
                        { color: set.setType === "normal" ? color.textDim : color.text },
                     ]}
                  >
                     {numberLabel}
                  </Text>
                  <Text style={[styles.prev, bodyTextStyle, { fontSize: 12, color: color.textDim }]} numberOfLines={1}>
                     {formatPrev(exerciseType, unit, prev)}
                  </Text>
                  {fields.map((field) => (
                     <SetFieldCell
                        key={field}
                        set={set}
                        field={field}
                        exerciseType={exerciseType}
                        unit={unit}
                        prev={prev}
                        isEditing={editingField === field}
                        isRulerActive={isRulerActive}
                        haptics={haptics}
                        plateStepKg={plateStepKg}
                        bodyTextStyle={bodyTextStyle}
                        onPressField={onPressField}
                        onRulerCommit={onRulerCommit}
                     />
                  ))}
                  <View style={styles.check}>
                     {set.prs.length > 0 ? <PrBadge moment={prMoment} seen={seenMoment} /> : null}
                     {onToggle ? (
                        <CheckBox checked={set.completed} onPress={onToggle} testID={`set-toggle-${set.id}`} />
                     ) : null}
                  </View>
               </Pressable>
               <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip, { borderRadius: radius.md }]}>
                  <Sheen trigger={prMoment} />
               </View>
            </Animated.View>
         </GestureDetector>
      </Animated.View>
   );
});

interface SetFieldCellProps {
   set: WSet;
   field: SetField;
   exerciseType: ExerciseType;
   unit: Unit;
   prev: SetValues | null;
   isEditing: boolean;
   isRulerActive: boolean;
   haptics: boolean;
   plateStepKg?: number;
   bodyTextStyle: TextStyle;
   onPressField?: (field: SetField) => void;
   onRulerCommit?: (patch: Partial<SetValues>) => void;
}

function SetFieldCell({
   set,
   field,
   exerciseType,
   unit,
   prev,
   isEditing,
   isRulerActive,
   haptics,
   plateStepKg,
   bodyTextStyle,
   onPressField,
   onRulerCommit,
}: SetFieldCellProps) {
   const { color, radius } = useTheme();
   const scale = dialScale(field, unit, plateStepKg);
   const formatValue = field === "durationSec" ? formatDuration : trimNumber;
   const currentValue = set[field];
   const previousValue = prev?.[field] ?? null;
   const startDisplayValue = rulerStart(
      currentValue == null ? null : toDisplay(field, currentValue, unit),
      previousValue == null ? null : toDisplay(field, previousValue, unit),
      scale,
   );

   return (
      <RulerCell
         style={styles.cell}
         enabled={isRulerActive}
         value={startDisplayValue}
         scale={scale}
         haptics={haptics}
         format={formatValue}
         onCommit={(committedValue) =>
            onRulerCommit?.({ [field]: toStorage(field, committedValue, unit) } as Partial<SetValues>)
         }
      >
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
                  borderColor: isEditing ? color.signal : "transparent",
               },
            ]}
         >
            <Text
               style={[bodyTextStyle, { color: currentValue == null ? color.textDim : color.text }]}
               numberOfLines={1}
            >
               {formatFieldValue(field, currentValue, unit)}
            </Text>
         </Pressable>
      </RulerCell>
   );
}

function SwipeDeleteBackdrop({ swipe }: { swipe: SwipeState }) {
   const { radius } = useTheme();
   const underStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, -swipe.translateX.value / 24) }));
   const pillStyle = useAnimatedStyle(() => ({
      transform: [{ scale: interpolate(swipe.armed.value, [0, 1], [1, 1.08]) }],
   }));
   const metalStyle = useAnimatedStyle(() => ({ opacity: swipe.armed.value }));

   return (
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.under, underStyle]}>
         <Animated.View style={pillStyle}>
            <Glass style={[styles.pill, { borderRadius: radius.pill }]}>
               <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, metalStyle]}>
                  <Metal height={PILL_HEIGHT} />
               </Animated.View>
               <ArmedLabel armed={swipe.armed} />
            </Glass>
         </Animated.View>
      </Animated.View>
   );
}

/** DELETE in dim text; once armed the pill is chrome, so the label turns to the metal ink. */
function ArmedLabel({ armed }: { armed: SharedValue<number> }) {
   const { color, metal } = useTheme();
   const dimStyle = useAnimatedStyle(() => ({ opacity: 1 - armed.value }));
   const inkStyle = useAnimatedStyle(() => ({ opacity: armed.value }));
   return (
      <View style={styles.pillLabel}>
         <Animated.View style={dimStyle}>
            <Mono style={{ fontSize: 10, color: color.textDim }}>DELETE</Mono>
         </Animated.View>
         <Animated.View style={[StyleSheet.absoluteFill, styles.pillLabel, inkStyle]}>
            <Mono style={{ fontSize: 10, color: metal.ink }}>DELETE</Mono>
         </Animated.View>
      </View>
   );
}

/** With a moment, the badge rises in with the liquid appear, then a smaller sheen passes at 60% of it. */
function PrBadge({ moment, seen }: { moment: number; seen: number }) {
   const { color, font, radius } = useTheme();
   // Latched at mount so the badge sheen isn't cut off when the row marks the token seen.
   const [isPlaying] = useState(() => shouldPlayMoment(moment, seen));
   return (
      <Animated.View
         entering={isPlaying ? chipIn : undefined}
         style={[styles.pr, { borderColor: color.accent, borderRadius: radius.sm }]}
      >
         <Text style={{ fontFamily: font.mono, fontSize: 9, color: color.accent }}>PR</Text>
         {isPlaying ? <Sheen trigger={moment} playOnMount delay={LIQUID_MS * 0.6} strength={0.7} /> : null}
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
   under: { alignItems: "flex-end", justifyContent: "center", paddingRight: 8 },
   pill: { width: PILL_WIDTH, height: PILL_HEIGHT, alignItems: "center", justifyContent: "center" },
   pillLabel: { flex: 1, alignItems: "center", justifyContent: "center" },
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
