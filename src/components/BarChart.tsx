import React from 'react';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { useEntrance } from '../ui/useChartPlay';

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** One bar that grows from the baseline, staggered by index. */
function Bar({
  x,
  baseline,
  height,
  width,
  index,
  playKey,
  fill,
}: {
  x: number;
  baseline: number;
  height: number;
  width: number;
  index: number;
  playKey?: number;
  fill: string;
}) {
  const progress = useEntrance(playKey, index * BAR_STAGGER_MS);
  const animatedProps = useAnimatedProps(() => ({
    y: baseline - height * progress.value,
    height: height * progress.value,
  }));
  return <AnimatedRect x={x} width={width} rx={2} fill={fill} animatedProps={animatedProps} />;
}

export interface BarDatum {
  label: string;
  value: number;
}

const BAR_STAGGER_MS = 25;
const LABEL_AREA_HEIGHT = 18;
const BAR_FRACTION = 0.6;
/** Label every third bar, plus the last one, so labels do not collide on a phone. */
const LABEL_INTERVAL = 3;

/**
 * Accent bars scaled to the largest value. Zero values draw as nothing, and the baseline is always
 * shown. Labels use the mono face.
 */
export function BarChart({ bars, width, height = 140, playKey }: { bars: BarDatum[]; width: number; height?: number; playKey?: number }) {
  const { color, font } = useTheme();
  const plotHeight = Math.max(0, height - LABEL_AREA_HEIGHT);
  const baseline = plotHeight;
  const slotWidth = bars.length > 0 ? width / bars.length : 0;
  const barWidth = slotWidth * BAR_FRACTION;
  const maxValue = bars.reduce((currentMax, bar) => Math.max(currentMax, bar.value), 0);

  return (
    <Svg width={width} height={height}>
      <Line x1={0} x2={width} y1={baseline} y2={baseline} stroke={color.glassBorder} strokeWidth={1} />
      {bars.map((bar, index) => {
        const barHeight = maxValue > 0 ? (bar.value / maxValue) * plotHeight : 0;
        const barX = index * slotWidth + (slotWidth - barWidth) / 2;
        const showLabel = index % LABEL_INTERVAL === 0 || index === bars.length - 1;
        return (
          <React.Fragment key={`${index}-${bar.label}`}>
            {barHeight > 0 ? (
              <Bar x={barX} baseline={baseline} height={barHeight} width={barWidth} index={index} playKey={playKey} fill={color.accent} />
            ) : null}
            {showLabel ? (
              <SvgText
                x={index * slotWidth + slotWidth / 2}
                y={height - 4}
                textAnchor="middle"
                fontFamily={font.mono}
                fontSize={9}
                fill={color.textDim}
              >
                {bar.label}
              </SvgText>
            ) : null}
          </React.Fragment>
        );
      })}
    </Svg>
  );
}
