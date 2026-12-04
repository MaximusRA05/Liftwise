import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme } from '../theme/ThemeProvider';

export interface GlassProps {
  style?: StyleProp<ViewStyle>;
  fallback?: boolean;
  testID?: string;
  children?: React.ReactNode;
}

/**
 * A frosted panel: 5% fill, 10% border, 1px inner top highlight (DESIGN.md §6a).
 * Real blur on iOS only; elsewhere a solid translucent fill that must look right on its own.
 */
export function Glass({ style, fallback = false, testID, children }: GlassProps) {
  const { color, radius, blurIntensity } = useTheme();
  const shape = { borderRadius: radius.lg, borderWidth: 1, borderColor: color.glassBorder, overflow: 'hidden' as const };
  const highlight = <View pointerEvents="none" style={[styles.highlight, { backgroundColor: color.text }]} />;

  if (fallback || Platform.OS !== 'ios') {
    return (
      <View testID={testID} style={[shape, { backgroundColor: color.glassFallback }, style]}>
        {highlight}
        {children}
      </View>
    );
  }

  return (
    <BlurView testID={testID} tint="dark" intensity={blurIntensity} style={[shape, { backgroundColor: color.glassFill }, style]}>
      {highlight}
      {children}
    </BlurView>
  );
}

const styles = StyleSheet.create({
  highlight: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, opacity: 0.08 },
});
