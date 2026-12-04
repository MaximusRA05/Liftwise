import React from 'react';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { useEntrance } from '../ui/useChartPlay';

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** One bar that grows from the baseline, staggered by index. */
function Bar({ x, baseline, h, w, index, playKey, fill }: {
  x: number; baseline: number; h: number; w: number; index: number; playKey?: number; fill: string;
}) {
  const p = useEntrance(playKey, index * 25);
  const animatedProps = useAnimatedProps(() => ({
    y: baseline - h * p.value,
    height: h * p.value,
  }));
  return <AnimatedRect x={x} width={w} rx={2} fill={fill} animatedProps={animatedProps} />;
}

export interface BarDatum {
  label: string;
  value: number;
}

const LABEL_AREA = 18;
const BAR_FRACTION = 0.6;
/** Label every third bar, plus the last one, so labels do not collide on a phone. */
const LABEL_EVERY = 3;

/**
 * Accent bars scaled to the largest value. Zero values draw as nothing, and the baseline is always
 * shown. Labels use the mono face.
 */
export function BarChart({ bars, width, height = 140, playKey }: { bars: BarDatum[]; width: number; height?: number; playKey?: number }) {
  const { color, font } = useTheme();
  const innerH = Math.max(0, height - LABEL_AREA);
  const baseline = innerH;
  const slot = bars.length > 0 ? width / bars.length : 0;
  const barW = slot * BAR_FRACTION;
  const maxValue = bars.reduce((m, b) => (b.value > m ? b.value : m), 0);

  return (
    <Svg width={width} height={height}>
      <Line x1={0} x2={width} y1={baseline} y2={baseline} stroke={color.glassBorder} strokeWidth={1} />
      {bars.map((b, i) => {
        const h = maxValue > 0 ? (b.value / maxValue) * innerH : 0;
        const x = i * slot + (slot - barW) / 2;
        const showLabel = i % LABEL_EVERY === 0 || i === bars.length - 1;
        return (
          <React.Fragment key={`${i}-${b.label}`}>
            {h > 0 ? <Bar x={x} baseline={baseline} h={h} w={barW} index={i} playKey={playKey} fill={color.accent} /> : null}
            {showLabel ? (
              <SvgText
                x={i * slot + slot / 2}
                y={height - 4}
                textAnchor="middle"
                fontFamily={font.mono}
                fontSize={9}
                fill={color.textDim}
              >
                {b.label}
              </SvgText>
            ) : null}
          </React.Fragment>
        );
      })}
    </Svg>
  );
}
