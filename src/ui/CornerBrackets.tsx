import React, { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { cornerIn } from './coachMotion';

const ARM = 18;
const WEIGHT = 1.5;

/**
 * Viewfinder corner brackets (DESIGN.md §5). Wraps its children; the brackets sit on the corners and ignore touches.
 * `lockOn`: the four corners fly in from the frame's centre once, when it first shows.
 */
export function CornerBrackets({ children, style, lockOn = false }: { children: React.ReactNode; style?: ViewStyle; lockOn?: boolean }) {
  const { color } = useTheme();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const base = { position: 'absolute' as const, width: ARM, height: ARM, borderColor: color.text };
  const onLayout = lockOn ? (e: LayoutChangeEvent) => setSize((s) => s ?? { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }) : undefined;
  // Offsets from each corner to the centre of the frame.
  const dx = size ? size.w / 2 - ARM / 2 : 0;
  const dy = size ? size.h / 2 - ARM / 2 : 0;
  const corner = (key: string, pos: ViewStyle, borders: ViewStyle, fx: number, fy: number) =>
    lockOn ? (
      size ? <Animated.View key={key} entering={cornerIn(fx * dx, fy * dy)} style={[base, pos, borders]} /> : null
    ) : (
      <View key={key} style={[base, pos, borders]} />
    );
  return (
    <View style={style} onLayout={onLayout}>
      {children}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim]}>
        {corner('tl', { top: 0, left: 0 }, { borderTopWidth: WEIGHT, borderLeftWidth: WEIGHT }, 1, 1)}
        {corner('tr', { top: 0, right: 0 }, { borderTopWidth: WEIGHT, borderRightWidth: WEIGHT }, -1, 1)}
        {corner('bl', { bottom: 0, left: 0 }, { borderBottomWidth: WEIGHT, borderLeftWidth: WEIGHT }, 1, -1)}
        {corner('br', { bottom: 0, right: 0 }, { borderBottomWidth: WEIGHT, borderRightWidth: WEIGHT }, -1, -1)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ dim: { opacity: 0.35 } });
