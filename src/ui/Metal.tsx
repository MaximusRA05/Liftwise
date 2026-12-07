import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { grainLines } from '../domain/grain';
import { useTheme } from '../theme/ThemeProvider';
import { useSvgId } from './useSvgId';

const GRAIN_SEED = 4;
/** Grain is drawn only on surfaces at least this tall; smaller ones read as noise. */
const GRAIN_MIN_HEIGHT = 32;

/**
 * Light brushed chrome (DESIGN.md §6a): body gradient, top highlight, bottom reflection,
 * seeded grain and a rim. Place it as the first child of a view with `overflow: 'hidden'`
 * and the radius; `height` is the surface's layout height.
 */
/** `rim` false drops the dark edge, for a fill that grows across a track (its edge would show as a dark line). */
export function Metal({ height, rim = true }: { height: number; rim?: boolean }) {
  const { metal } = useTheme();
  const id = useSvgId('metal');
  const lines = React.useMemo(() => (height >= GRAIN_MIN_HEIGHT ? grainLines(GRAIN_SEED, height) : []), [height]);
  const body = `${id}b`;
  const hi = `${id}h`;
  const re = `${id}r`;
  const shade = `${id}s`;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={body} x1="0" y1="0" x2="0" y2="1">
            {metal.body.map((c, i) => (
              <Stop key={i} offset={metal.bodyStops[i]} stopColor={c} />
            ))}
          </LinearGradient>
          <RadialGradient id={hi} cx="0.4" cy="0.14" rx="0.6" ry="0.32" fx="0.4" fy="0.14">
            <Stop offset={0} stopColor={metal.highlight} stopOpacity={metal.highlightOpacity} />
            <Stop offset={1} stopColor={metal.highlight} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={re} cx="0.5" cy="0.82" rx="0.55" ry="0.3" fx="0.5" fy="0.82">
            <Stop offset={0} stopColor={metal.reflection} stopOpacity={metal.reflectionOpacity} />
            <Stop offset={1} stopColor={metal.reflection} stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id={shade} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={metal.rimDark} stopOpacity={0} />
            <Stop offset={1} stopColor={metal.rimDark} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${body})`} />
        <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${hi})`} />
        <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${re})`} />
        {lines.map((l, i) => (
          <Line
            key={i}
            x1={0}
            x2="100%"
            y1={l.y}
            y2={l.y}
            stroke={l.light ? metal.grainLight : metal.grainDark}
            strokeWidth={0.5}
            strokeOpacity={l.opacity}
          />
        ))}
        <Rect x={0} y="70%" width="100%" height="30%" fill={`url(#${shade})`} opacity={0.35} />
        {/* Inset dark rim: a 2px stroke whose outer half the parent's overflow clips. */}
        {rim ? <Rect x={0} y={0} width="100%" height="100%" fill="none" stroke={metal.rimDark} strokeWidth={2} /> : null}
        {rim ? <Rect x={0} y={0} width="100%" height={1} fill={metal.rimLight} /> : null}
      </Svg>
    </View>
  );
}
