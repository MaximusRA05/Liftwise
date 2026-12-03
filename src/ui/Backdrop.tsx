import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Pattern, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { useSvgId } from './useSvgId';

const GRID = 24;
const GLOW_SIZE = 260;

export function Backdrop({ children }: { children?: React.ReactNode }) {
  const { color, glowOpacity } = useTheme();
  const glowId = useSvgId('glow');
  const gridId = useSvgId('grid');
  const fadeId = useSvgId('fade');

  return (
    <View style={[styles.root, { backgroundColor: color.bg }]}>
      <View pointerEvents="none" style={[styles.glow, { top: -70, right: -90 }]}>
        <Svg width={GLOW_SIZE} height={GLOW_SIZE}>
          <Defs>
            <RadialGradient id={glowId} cx="50%" cy="50%" r="50%">
              <Stop offset={0} stopColor={color.glow} stopOpacity={glowOpacity} />
              <Stop offset={1} stopColor={color.glow} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={GLOW_SIZE} height={GLOW_SIZE} fill={`url(#${glowId})`} />
        </Svg>
      </View>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%">
          <Defs>
            <Pattern id={gridId} x={0} y={0} width={GRID} height={GRID} patternUnits="userSpaceOnUse">
              <Path d={`M ${GRID} 0 L 0 0 0 ${GRID}`} fill="none" stroke={color.gridLine} strokeWidth={1} />
            </Pattern>
            {/* Overlay that is transparent at the top and solid bg by 60% height, so the grid fades out. */}
            <LinearGradient id={fadeId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset={0} stopColor={color.bg} stopOpacity={0} />
              <Stop offset={0.6} stopColor={color.bg} stopOpacity={1} />
              <Stop offset={1} stopColor={color.bg} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${gridId})`} />
          <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${fadeId})`} />
        </Svg>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    width: GLOW_SIZE,
    height: GLOW_SIZE,
  },
});
