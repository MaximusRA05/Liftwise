import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { useSvgId } from './useSvgId';

/**
 * The Y2K gloss laid over the silver accent: white 50% → 0 across the top half, plus a 1px
 * inner top highlight. Place it as the first child of a view with `overflow: 'hidden'`.
 * Shared by primary buttons, completed-set checks and the active tab pill (DESIGN.md §6a).
 */
export function Gloss() {
  const { color } = useTheme();
  const id = useSvgId('gloss');
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={color.text} stopOpacity={0.5} />
            <Stop offset={0.5} stopColor={color.text} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
      <View style={[styles.highlight, { backgroundColor: color.text }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  highlight: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, opacity: 0.6 },
});
