import React from "react";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import { useTheme } from "../theme/ThemeProvider";
import { layoutLine, linePath, type ChartDatum, type Padding } from "./lineChartLayout";

const PAD: Padding = { left: 48, right: 12, top: 24, bottom: 24 };
const DOT_R = 2.5;
const LATEST_R = 4.5;
const GLOW_R = 11;

export interface LineChartProps {
   /** Points in DISPLAY units, ascending by t. */
   data: ChartDatum[];
   /** Printed above the top-left of the plot, e.g. KG or PER MI. */
   unitLabel: string;
   width: number;
   height?: number;
   /** Formats axis values, which are already in display units. */
   formatValue?: (v: number) => string;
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
export function LineChart({ data, unitLabel, width, height = 200, formatValue = defaultFormat }: LineChartProps) {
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
            <Path
               d={linePath(points)}
               stroke={color.accent}
               strokeWidth={2}
               strokeLinejoin="round"
               strokeLinecap="round"
               fill="none"
            />
         ) : null}
         {points.slice(0, -1).map((p, i) => (
            <Circle key={`${i}-${p.t}`} cx={p.x} cy={p.y} r={DOT_R} fill={color.accent} />
         ))}
         {latest ? (
            <>
               <Circle cx={latest.x} cy={latest.y} r={GLOW_R} fill={color.glow} fillOpacity={0.25} />
               <Circle cx={latest.x} cy={latest.y} r={LATEST_R} fill={color.accent} />
            </>
         ) : null}
      </Svg>
   );
}
