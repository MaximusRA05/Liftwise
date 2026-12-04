import React from 'react';
import { Pressable, Text } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export function FilterChip({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { color, font, radius } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={6}
      style={{
        marginRight: 8,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: selected ? color.accent : color.glassBorder,
        backgroundColor: selected ? color.accent : color.glassFill,
      }}
    >
      <Text
        style={{
          fontFamily: font.mono,
          fontSize: 11,
          letterSpacing: 0.5,
          textTransform: 'uppercase',
          color: selected ? color.accentInk : color.textDim,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
