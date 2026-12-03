import React from 'react';
import Svg, { Defs, LinearGradient, Stop, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { useSvgId } from './useSvgId';

export function ChromeText({ children, size = 44 }: { children: string; size?: number }) {
  const { chrome, font } = useTheme();
  const gradientId = useSvgId('chrome');
  const stops = chrome.map((stopColor, i) => (
    <Stop key={`${i}-${stopColor}`} offset={chrome.length === 1 ? 0 : i / (chrome.length - 1)} stopColor={stopColor} />
  ));

  return (
    <Svg width="100%" height={size}>
      <Defs>
        <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          {stops}
        </LinearGradient>
      </Defs>
      <SvgText
        x={0}
        y={size * 0.9}
        fill={`url(#${gradientId})`}
        fontFamily={font.displayHeavy}
        fontSize={size}
      >
        {children.toUpperCase()}
      </SvgText>
    </Svg>
  );
}
