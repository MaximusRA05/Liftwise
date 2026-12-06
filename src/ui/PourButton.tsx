import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { Metal } from './Metal';
import { LIQUID_EASE, LIQUID_MS } from './liquid';

const H = 36;

// Module-level so the React Compiler lint sees no shared-value writes inside the component.
function runPour(pour: SharedValue<number>, sx: SharedValue<number>, sy: SharedValue<number>): void {
  const step = (v: number, share: number) => withTiming(v, { duration: LIQUID_MS * share, easing: LIQUID_EASE });
  pour.value = withTiming(1, { duration: LIQUID_MS, easing: LIQUID_EASE });
  sx.value = withSequence(step(1.04, 0.5), step(1, 0.5));
  sy.value = withSequence(step(0.92, 0.5), step(1, 0.5));
}

/**
 * The "button saved" moment (DESIGN.md §5, like the rest bar's GO pour): a ghost pill that fills with chrome
 * from the bottom, squashes once, and whose label flips to `done`. Plays once on mount; it is not pressable.
 */
export function PourButton({ label, done }: { label: string; done: string }) {
  const { color, font, radius, metal } = useTheme();
  const pour = useSharedValue(0);
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  React.useEffect(() => runPour(pour, sx, sy), [pour, sx, sy]);
  const squash = useAnimatedStyle(() => ({ transform: [{ scaleX: sx.value }, { scaleY: sy.value }] }));
  const fill = useAnimatedStyle(() => ({ height: pour.value * H, opacity: Math.min(1, pour.value * 2) }));
  const inkIn = useAnimatedStyle(() => ({ opacity: pour.value }));
  const inkOut = useAnimatedStyle(() => ({ opacity: 1 - pour.value }));
  return (
    <Animated.View style={[styles.wrap, squash]}>
      <View style={[styles.base, { borderRadius: radius.pill, borderColor: color.glassBorder, backgroundColor: color.glassFill }]}>
        <Animated.View pointerEvents="none" style={[styles.fill, { backgroundColor: metal.body[2] }, fill]}>
          <View style={styles.metal}>
            <Metal height={H} />
          </View>
        </Animated.View>
        <Animated.Text style={[styles.label, { fontFamily: font.uiBold, color: color.text }, inkOut]}>{label.toUpperCase()}</Animated.Text>
        <Animated.Text
          style={[styles.label, styles.over, { fontFamily: font.uiBold, color: metal.ink, textShadowColor: metal.inkShadow, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 0 }, inkIn]}
        >
          {done.toUpperCase()}
        </Animated.Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'flex-start' },
  base: { overflow: 'hidden', borderWidth: 1, height: H, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  fill: { position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  metal: { position: 'absolute', left: 0, right: 0, bottom: 0, height: H },
  label: { fontSize: 12, letterSpacing: 0.8 },
  over: { position: 'absolute' },
});
