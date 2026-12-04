import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { Gloss } from './Gloss';

/**
 * 22px square, 7px corners. Checked: silver with gloss and a dark tick (DESIGN.md §6a).
 * `label`, when given, replaces the tick while checked (the picker shows a pick's position number).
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
  const { color, font } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.box,
        {
          borderWidth: checked ? 0 : 1,
          borderColor: color.lineStrong,
          backgroundColor: checked ? color.accent : 'transparent',
          transform: [{ scale: pressed ? 0.92 : 1 }],
        },
      ]}
    >
      {checked ? <Gloss /> : null}
      {checked ? (
        <Text style={{ fontFamily: label ? font.mono : font.uiBold, fontSize: label ? 10.5 : 11, color: color.accentInk, fontVariant: ['tabular-nums'] }}>
          {label ?? '✓'}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { width: 22, height: 22, borderRadius: 7, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
