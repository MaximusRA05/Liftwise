import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

const ARM = 18;
const WEIGHT = 1.5;

/** Viewfinder corner brackets (DESIGN.md §5). Wraps its children; the brackets sit on the corners and ignore touches. */
export function CornerBrackets({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { color } = useTheme();
  const base = { position: 'absolute' as const, width: ARM, height: ARM, borderColor: color.text };
  return (
    <View style={style}>
      {children}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim]}>
        <View style={[base, { top: 0, left: 0, borderTopWidth: WEIGHT, borderLeftWidth: WEIGHT }]} />
        <View style={[base, { top: 0, right: 0, borderTopWidth: WEIGHT, borderRightWidth: WEIGHT }]} />
        <View style={[base, { bottom: 0, left: 0, borderBottomWidth: WEIGHT, borderLeftWidth: WEIGHT }]} />
        <View style={[base, { bottom: 0, right: 0, borderBottomWidth: WEIGHT, borderRightWidth: WEIGHT }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ dim: { opacity: 0.35 } });
