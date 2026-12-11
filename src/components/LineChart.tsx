import React from "react";
import Animated, { useAnimatedProps } from "react-native-reanimated";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import { useTheme } from "../theme/ThemeProvider";
import { useEntrance } from "../ui/useChartPlay";
import { layoutLine, linePath, polylineLength, type ChartDatum, type Padding } from "./lineChartLayout";

const CHART_PADDING: Padding = { left: 48, right: 12, top: 24, bottom: 24 };
const DOT_RADIUS = 2.5;
const LATEST_DOT_RADIUS = 4.5;
const GLOW_RADIUS = 11;

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const DRAW_DELAY_MS = 120;
const DRAW_DURATION_MS = 300;
const DOT_FADE_MS = 120;
const DOT_STAGGER_SPAN_MS = 280;
const LATEST_DELAY_MS = 400;

function DrawnLine({ pathData, length, stroke, playKey }: { pathData: string; length: number; stroke: string; playKey?: number }) {
   const progress = useEntrance(playKey, DRAW_DELAY_MS, DRAW_DURATION_MS);
   const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.value) }));
   return (
      <AnimatedPath
         d={pathData}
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
   const progress = useEntrance(playKey, delay, DOT_FADE_MS);
   const animatedProps = useAnimatedProps(() => ({ opacity: progress.value }));
   return <AnimatedCircle cx={cx} cy={cy} r={DOT_RADIUS} fill={fill} animatedProps={animatedProps} />;
}

/** The latest point and its glow scale from 0 to 1 about the point. */
function LatestPoint({ cx, cy, playKey, accent, glow }: { cx: number; cy: number; playKey?: number; accent: string; glow: string }) {
   const progress = useEntrance(playKey, LATEST_DELAY_MS);
   const glowProps = useAnimatedProps(() => ({ r: GLOW_RADIUS * progress.value }));
   const dotProps = useAnimatedProps(() => ({ r: LATEST_DOT_RADIUS * progress.value }));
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
   formatValue?: (value: number) => string;
   /** A change replays the entrance. */
   playKey?: number;
}

const formatDefaultValue = (value: number) => String(Math.round(value * 100) / 100);

const formatShortDate = (timestamp: number) => {
   const date = new Date(timestamp);
   return `${date.getMonth() + 1}/${date.getDate()}`;
};

/**
 * A line over time in accent. The latest point is drawn larger with a soft glow ring. Axis labels
 * use the mono face. One point draws as a single dot, and no points draws only the frame.
 */
export function LineChart({
   data,
   unitLabel,
   width,
   height = 200,
   formatValue = formatDefaultValue,
   playKey,
}: LineChartProps) {
   const { color, font } = useTheme();
   const { min, max, points } = layoutLine(data, width, height, CHART_PADDING);
   const topY = CHART_PADDING.top;
   const bottomY = height - CHART_PADDING.bottom;
   const middleY = (topY + bottomY) / 2;
   const latestPoint = points.length > 0 ? points[points.length - 1] : null;
   const axisStyle = { fontFamily: font.mono, fontSize: 10, fill: color.textDim };

   return (
      <Svg width={width} height={height}>
         {[topY, middleY, bottomY].map((lineY) => (
            <Line
               key={lineY}
               x1={CHART_PADDING.left}
               x2={width - CHART_PADDING.right}
               y1={lineY}
               y2={lineY}
               stroke={color.glassBorder}
               strokeWidth={1}
            />
         ))}
         <SvgText x={0} y={12} {...axisStyle}>
            {unitLabel}
         </SvgText>
         {data.length > 0 ? (
            <>
               <SvgText x={CHART_PADDING.left - 6} y={topY + 4} textAnchor="end" {...axisStyle}>
                  {formatValue(max)}
               </SvgText>
               <SvgText x={CHART_PADDING.left - 6} y={bottomY + 4} textAnchor="end" {...axisStyle}>
                  {formatValue(min)}
               </SvgText>
               <SvgText x={CHART_PADDING.left} y={height - 6} textAnchor="start" {...axisStyle}>
                  {formatShortDate(data[0].t)}
               </SvgText>
               {data.length > 1 ? (
                  <SvgText x={width - CHART_PADDING.right} y={height - 6} textAnchor="end" {...axisStyle}>
                     {formatShortDate(data[data.length - 1].t)}
                  </SvgText>
               ) : null}
            </>
         ) : null}
         {points.length > 1 ? (
            <DrawnLine pathData={linePath(points)} length={polylineLength(points)} stroke={color.accent} playKey={playKey} />
         ) : null}
         {points.slice(0, -1).map((point, index) => (
            <FadeDot
               key={`${index}-${point.t}`}
               cx={point.x}
               cy={point.y}
               delay={DRAW_DELAY_MS + (index / points.length) * DOT_STAGGER_SPAN_MS}
               playKey={playKey}
               fill={color.accent}
            />
         ))}
         {latestPoint ? (
            <LatestPoint cx={latestPoint.x} cy={latestPoint.y} playKey={playKey} accent={color.accent} glow={color.glow} />
         ) : null}
      </Svg>
   );
}
