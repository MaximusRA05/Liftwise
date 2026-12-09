import React, { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
   Easing,
   useAnimatedStyle,
   useSharedValue,
   withSequence,
   withTiming,
   type LayoutAnimation,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useTheme } from "../theme/ThemeProvider";
import { Glass } from "../ui/Glass";
import { LIQUID_EASE, LIQUID_MS } from "../ui/liquid";
import { Mono } from "../ui/Mono";

export const UNDO_MS = 4000;

/** Rises with the liquid appear: flat and wide, a slight counter-stretch, then rest. */
function toastIn(): LayoutAnimation {
   "worklet";
   const step = (v: number, share: number) => withTiming(v, { duration: LIQUID_MS * share, easing: LIQUID_EASE });
   const through = (mid: number, end: number) => withSequence(step(mid, 0.55), step(end, 0.45));
   return {
      initialValues: { opacity: 0.4, transform: [{ translateY: 40 }, { scaleX: 1.06 }, { scaleY: 0.6 }] },
      animations: {
         opacity: withTiming(1, { duration: LIQUID_MS * 0.55, easing: LIQUID_EASE }),
         transform: [{ translateY: through(-2, 0) }, { scaleX: through(0.98, 1) }, { scaleY: through(1.04, 1) }],
      },
   };
}

/** Sinks away: stretches, then drops out while fading. */
function toastOut(): LayoutAnimation {
   "worklet";
   const half = (a: number, b: number) =>
      withSequence(
         withTiming(a, { duration: LIQUID_MS * 0.45, easing: LIQUID_EASE }),
         withTiming(b, { duration: LIQUID_MS * 0.55, easing: LIQUID_EASE }),
      );
   return {
      initialValues: { opacity: 1, transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] },
      animations: {
         opacity: withTiming(0, { duration: LIQUID_MS, easing: Easing.out(Easing.cubic) }),
         transform: [{ translateY: half(8, 60) }, { scaleX: half(0.96, 0.9) }, { scaleY: half(1.06, 1.12) }],
      },
   };
}

/**
 * Undo pill at the bottom of the workout screen: `SET 3 DELETED` and UNDO, with a thin line that
 * shrinks over 4 s. Mount it with a fresh `key` per delete; it calls onExpire when the line runs out.
 */
export function UndoToast({
   label,
   bottom,
   onUndo,
   onExpire,
}: {
   label: string;
   bottom: number;
   onUndo(): void;
   onExpire(): void;
}) {
   const { color, radius } = useTheme();
   const left = useSharedValue(1);
   useEffect(() => {
      left.value = withTiming(0, { duration: UNDO_MS, easing: Easing.linear }, (done) => {
         if (done) scheduleOnRN(onExpire);
      });
      // Started once per mount; the parent re-keys the toast for a new delete.
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, []);
   const lineStyle = useAnimatedStyle(() => ({ width: `${left.value * 100}%` }));

   return (
      <Animated.View entering={toastIn} exiting={toastOut} style={[styles.anchor, { bottom }]} pointerEvents="box-none">
         <Glass style={[styles.pill, { borderRadius: radius.pill }]} testID="undo-toast">
            <View style={styles.row}>
               <Mono style={{ fontSize: 11, color: color.text }}>{label}</Mono>
               <Pressable
                  onPress={onUndo}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel="Undo delete"
                  testID="undo-delete"
               >
                  <Mono style={{ fontSize: 11, color: color.accent }}>UNDO</Mono>
               </Pressable>
            </View>
            <Animated.View style={[styles.line, { backgroundColor: color.accent }, lineStyle]} />
         </Glass>
      </Animated.View>
   );
}

const styles = StyleSheet.create({
   anchor: { position: "absolute", left: 0, right: 0, alignItems: "center" },
   pill: { minWidth: 220 },
   row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 24,
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 12,
   },
   line: { position: "absolute", left: 0, bottom: 0, height: 2, opacity: 0.6 },
});
