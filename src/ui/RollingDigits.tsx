import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { LIQUID_EASE, LIQUID_MS } from './liquid';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

// Module-level so the React Compiler lint sees no shared-value writes inside a component.
function rollTo(y: SharedValue<number>, to: number, animate: boolean): void {
  y.value = animate ? withTiming(to, { duration: LIQUID_MS, easing: LIQUID_EASE }) : to;
}

function Column({ digit, size, color, fontFamily }: { digit: number; size: number; color: string; fontFamily: string }) {
  const y = useSharedValue(-digit * size);
  useEffect(() => {
    rollTo(y, -digit * size, true);
  }, [y, digit, size]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <View style={{ height: size, width: size * 0.5, overflow: 'hidden' }}>
      <Animated.View style={style}>
        {DIGITS.map((d) => (
          <Text
            key={d}
            allowFontScaling={false}
            style={{ height: size, lineHeight: size, fontSize: size, fontFamily, color, textAlign: 'center' }}
          >
            {d}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

/**
 * A number that rolls digit by digit like an odometer. Each digit is a column of 0-9 that slides
 * (LIQUID_MS, LIQUID_EASE) when its digit changes. Separators ("." ":" "-") are static. Columns are
 * keyed from the right so a changing length keeps the low digits in place.
 */
export function RollingDigits({
  text,
  size = 56,
  color,
  fontFamily,
  testID,
}: {
  text: string;
  size?: number;
  color: string;
  fontFamily: string;
  testID?: string;
}) {
  const chars = text.split('');
  return (
    <View testID={testID} accessible accessibilityLabel={text} style={styles.row}>
      {chars.map((ch, i) => {
        const key = chars.length - i;
        return /\d/.test(ch) ? (
          <Column key={key} digit={Number(ch)} size={size} color={color} fontFamily={fontFamily} />
        ) : (
          <Text
            key={key}
            allowFontScaling={false}
            style={{ height: size, lineHeight: size, fontSize: size, fontFamily, color, width: size * 0.28, textAlign: 'center' }}
          >
            {ch}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
