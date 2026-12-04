import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { Gloss } from './Gloss';

export interface GlossButtonProps {
  label: string;
  onPress: () => void;
  /** primary: silver gloss pill, at most one per screen. ghost: glass pill with a mono label. */
  variant?: 'primary' | 'ghost';
  disabled?: boolean;
  testID?: string;
}

export function GlossButton({ label, onPress, variant = 'primary', disabled = false, testID }: GlossButtonProps) {
  const { color, font, radius } = useTheme();
  const primary = variant === 'primary';

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.base,
        {
          borderRadius: radius.pill,
          backgroundColor: primary ? color.accent : color.glassFill,
          borderWidth: primary ? 0 : 1,
          borderColor: color.glassBorder,
          opacity: disabled ? 0.35 : 1,
          transform: [{ scale: pressed && !disabled ? 0.96 : 1 }],
        },
      ]}
    >
      {primary ? <Gloss /> : null}
      <Text
        style={
          primary
            ? { fontFamily: font.uiBold, fontSize: 12, letterSpacing: 0.8, color: color.accentInk }
            : { fontFamily: font.mono, fontSize: 11, letterSpacing: 0.5, color: color.text }
        }
      >
        {label.toUpperCase()}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'flex-start',
    overflow: 'hidden',
    paddingVertical: 8,
    paddingHorizontal: 16,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
