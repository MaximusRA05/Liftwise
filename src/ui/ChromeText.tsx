import React from 'react';
import Svg, { Defs, LinearGradient, Stop, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { useSvgId } from './useSvgId';

export function ChromeText({ children, size = 44, align = 'left' }: { children: string; size?: number; align?: 'left' | 'center' }) {
  const { chrome, chromeStops, font } = useTheme();
  const gradientId = useSvgId('chrome');
  const useStops = chromeStops.length === chrome.length;
  const stops = chrome.map((stopColor, i) => {
    const offset = useStops ? chromeStops[i] : chrome.length === 1 ? 0 : i / (chrome.length - 1);
    return <Stop key={`${i}-${stopColor}`} offset={offset} stopColor={stopColor} />;
  });

  return (
    <Svg width="100%" height={size}>
      <Defs>
        <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          {stops}
        </LinearGradient>
      </Defs>
      <SvgText
        x={align === 'center' ? '50%' : 0}
        textAnchor={align === 'center' ? 'middle' : 'start'}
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
