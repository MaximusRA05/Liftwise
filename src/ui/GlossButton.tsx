import React, { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import Animated from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { Gloss } from './Gloss';
import { useSquash } from './liquid';
import { Sheen } from './Sheen';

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
  // Primary buttons squash and catch the light (DESIGN.md §5); ghost buttons keep the plain press.
  const liquid = primary && !disabled;
  const squash = useSquash(liquid);
  const [presses, setPresses] = useState(0);
  const onPressIn = () => {
    squash.onPressIn();
    if (liquid) setPresses((n) => n + 1);
  };

  return (
    <Animated.View style={[styles.wrap, squash.style]}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        onPressIn={onPressIn}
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
            transform: [{ scale: pressed && !disabled && !primary ? 0.96 : 1 }],
          },
        ]}
      >
        {primary ? <Gloss /> : null}
        {liquid ? <Sheen trigger={presses} strength={0.7} /> : null}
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
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'flex-start' },
  base: {
    overflow: 'hidden',
    paddingVertical: 8,
    paddingHorizontal: 16,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
