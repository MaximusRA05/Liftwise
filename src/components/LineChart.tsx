import React from "react";
import Animated, { useAnimatedProps } from "react-native-reanimated";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import { useTheme } from "../theme/ThemeProvider";
import { useEntrance } from "../ui/useChartPlay";
import { layoutLine, linePath, polylineLength, type ChartDatum, type Padding } from "./lineChartLayout";

const PAD: Padding = { left: 48, right: 12, top: 24, bottom: 24 };
const DOT_R = 2.5;
const LATEST_R = 4.5;
const GLOW_R = 11;

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const DRAW_DELAY = 120;
const DRAW_MS = 300;
const DOT_MS = 120;
const LATEST_DELAY = 400;

function DrawnLine({ d, length, stroke, playKey }: { d: string; length: number; stroke: string; playKey?: number }) {
   const p = useEntrance(playKey, DRAW_DELAY, DRAW_MS);
   const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - p.value) }));
   return (
      <AnimatedPath
         d={d}
         stroke={stroke}
         strokeWidth={2}
         strokeLinejoin="round"
         strokeLinecap="round"
         fill="none"
         strokeDasharray={[length, length]}
         animatedProps={animatedProps}
      />
   );
}

function FadeDot({ cx, cy, delay, playKey, fill }: { cx: number; cy: number; delay: number; playKey?: number; fill: string }) {
   const p = useEntrance(playKey, delay, DOT_MS);
   const animatedProps = useAnimatedProps(() => ({ opacity: p.value }));
   return <AnimatedCircle cx={cx} cy={cy} r={DOT_R} fill={fill} animatedProps={animatedProps} />;
}

/** The latest point and its glow scale from 0 to 1 about the point. */
function LatestPoint({ cx, cy, playKey, accent, glow }: { cx: number; cy: number; playKey?: number; accent: string; glow: string }) {
   const p = useEntrance(playKey, LATEST_DELAY);
   const glowProps = useAnimatedProps(() => ({ r: GLOW_R * p.value }));
   const dotProps = useAnimatedProps(() => ({ r: LATEST_R * p.value }));
   return (
      <>
         <AnimatedCircle cx={cx} cy={cy} fill={glow} fillOpacity={0.25} animatedProps={glowProps} />
         <AnimatedCircle cx={cx} cy={cy} fill={accent} animatedProps={dotProps} />
      </>
   );
}

export interface LineChartProps {
   /** Points in DISPLAY units, ascending by t. */
   data: ChartDatum[];
   /** Printed above the top-left of the plot, e.g. KG or PER MI. */
   unitLabel: string;
   width: number;
   height?: number;
   /** Formats axis values, which are already in display units. */
   formatValue?: (v: number) => string;
   /** A change replays the entrance. */
   playKey?: number;
}

const defaultFormat = (v: number) => String(Math.round(v * 100) / 100);

const shortDate = (t: number) => {
   const d = new Date(t);
   return `${d.getMonth() + 1}/${d.getDate()}`;
};

/**
 * A line over time in accent. The latest point is drawn larger with a soft glow ring. Axis labels
 * use the mono face. One point draws as a single dot, and no points draws only the frame.
 */
export function LineChart({ data, unitLabel, width, height = 200, formatValue = defaultFormat, playKey }: LineChartProps) {
   const { color, font } = useTheme();
   const { min, max, points } = layoutLine(data, width, height, PAD);
   const top = PAD.top;
   const bottom = height - PAD.bottom;
   const mid = (top + bottom) / 2;
   const latest = points.length > 0 ? points[points.length - 1] : null;
   const axisStyle = { fontFamily: font.mono, fontSize: 10, fill: color.textDim };

   return (
      <Svg width={width} height={height}>
         {[top, mid, bottom].map((y) => (
            <Line
               key={y}
               x1={PAD.left}
               x2={width - PAD.right}
               y1={y}
               y2={y}
               stroke={color.glassBorder}
               strokeWidth={1}
            />
         ))}
         <SvgText x={0} y={12} {...axisStyle}>
            {unitLabel}
         </SvgText>
         {data.length > 0 ? (
            <>
               <SvgText x={PAD.left - 6} y={top + 4} textAnchor="end" {...axisStyle}>
                  {formatValue(max)}
               </SvgText>
               <SvgText x={PAD.left - 6} y={bottom + 4} textAnchor="end" {...axisStyle}>
                  {formatValue(min)}
               </SvgText>
               <SvgText x={PAD.left} y={height - 6} textAnchor="start" {...axisStyle}>
                  {shortDate(data[0].t)}
               </SvgText>
               {data.length > 1 ? (
                  <SvgText x={width - PAD.right} y={height - 6} textAnchor="end" {...axisStyle}>
                     {shortDate(data[data.length - 1].t)}
                  </SvgText>
               ) : null}
            </>
         ) : null}
         {points.length > 1 ? (
            <DrawnLine d={linePath(points)} length={polylineLength(points)} stroke={color.accent} playKey={playKey} />
         ) : null}
         {points.slice(0, -1).map((p, i) => (
            <FadeDot
               key={`${i}-${p.t}`}
               cx={p.x}
               cy={p.y}
               delay={DRAW_DELAY + (i / points.length) * 280}
               playKey={playKey}
               fill={color.accent}
            />
         ))}
         {latest ? (
            <LatestPoint cx={latest.x} cy={latest.y} playKey={playKey} accent={color.accent} glow={color.glow} />
         ) : null}
      </Svg>
   );
}
