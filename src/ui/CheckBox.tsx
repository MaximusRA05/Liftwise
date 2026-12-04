import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import Animated from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { Metal } from './Metal';
import { useSquash } from './liquid';

/**
 * 22px square, 7px corners. Checked: brushed chrome with a dark tick (DESIGN.md §6a).
 * `label`, when given, replaces the tick while checked (the picker shows a pick's position number).
 * Squashes on press (DESIGN.md §5).
 */
export function CheckBox({
  checked,
  onPress,
  testID,
  label,
}: {
  checked: boolean;
  onPress: () => void;
  testID?: string;
  label?: string;
}) {
  const { color, font, metal } = useTheme();
  const squash = useSquash(true);
  return (
    // The wrapper is exactly the box's size, so it sits where the box did and squashes around its centre.
    <Animated.View style={[styles.size, squash.style]}>
      <Pressable
        testID={testID}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        onPress={onPress}
        onPressIn={squash.onPressIn}
        hitSlop={8}
        style={[
          styles.box,
          {
            borderWidth: checked ? 0 : 1,
            borderColor: color.lineStrong,
            backgroundColor: checked ? metal.body[2] : 'transparent',
          },
        ]}
      >
        {checked ? <Metal height={22} /> : null}
        {checked ? (
          <Text style={{ fontFamily: label ? font.mono : font.uiBold, fontSize: label ? 10.5 : 11, color: metal.ink, textShadowColor: metal.inkShadow, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 0, fontVariant: ['tabular-nums'] }}>
            {label ?? '✓'}
          </Text>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  size: { width: 22, height: 22 },
  box: { width: 22, height: 22, borderRadius: 7, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
