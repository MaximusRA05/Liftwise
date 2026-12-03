import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { useSvgId } from './useSvgId';

export interface GlossButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost';
  disabled?: boolean;
  testID?: string;
}

export function GlossButton({ label, onPress, variant = 'primary', disabled = false, testID }: GlossButtonProps) {
  const { color, font, radius } = useTheme();
  const gradientId = useSvgId('gloss');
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
          backgroundColor: primary ? color.accent : 'transparent',
          borderWidth: primary ? 0 : 1,
          borderColor: color.glassBorder,
          opacity: disabled ? 0.35 : pressed ? 0.7 : 1,
        },
      ]}
    >
      {primary ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset={0} stopColor={color.text} stopOpacity={0.5} />
                <Stop offset={0.5} stopColor={color.text} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${gradientId})`} />
          </Svg>
        </View>
      ) : null}
      <Text
        style={{
          fontFamily: font.uiBold,
          fontSize: 12,
          letterSpacing: 0.8,
          color: primary ? color.accentInk : color.text,
        }}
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
    paddingVertical: 9,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
