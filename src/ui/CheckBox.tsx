import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export function CheckBox({ checked, onPress, testID }: { checked: boolean; onPress: () => void; testID?: string }) {
  const { color, font, radius } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      hitSlop={8}
      style={[
        styles.box,
        {
          borderRadius: radius.sm,
          borderWidth: checked ? 0 : 1,
          borderColor: color.glassBorder,
          backgroundColor: checked ? color.accent : 'transparent',
        },
      ]}
    >
      {checked ? <Text style={{ fontFamily: font.uiBold, fontSize: 11, color: color.accentInk }}>✓</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
