import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export type TabIconName = 'train' | 'history' | 'progress' | 'coach' | 'settings';

/** Line icons on a 24px grid, drawn with the theme color passed in. No icon font needed. */
export function TabIcon({ name, color, size = 22 }: { name: TabIconName; color: string; size?: number }) {
  const stroke = { stroke: color, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'train' ? (
        // Dumbbell: bar, two plates per side.
        <Path {...stroke} d="M6.5 12h11 M6.5 7.5v9 M17.5 7.5v9 M3.5 10v4 M20.5 10v4" />
      ) : name === 'history' ? (
        <>
          <Circle {...stroke} cx={12} cy={12} r={8.5} />
          <Path {...stroke} d="M12 7.5V12l3 2" />
        </>
      ) : name === 'progress' ? (
        <Path {...stroke} d="M3.5 17.5l5-5.5 4 3 8-8.5 M15.5 6.5h5v5" />
      ) : name === 'coach' ? (
        // Speech bubble with two lines of text.
        <Path {...stroke} d="M4.5 5.5h15v10h-8l-4.5 4v-4h-2.5z M8.5 9.5h7 M8.5 12.5h4" />
      ) : (
        // Settings as three sliders (reads cleaner than a gear at this size).
        <>
          <Path {...stroke} d="M4 7h16 M4 12h16 M4 17h16" />
          <Circle cx={9} cy={7} r={2.2} fill={color} />
          <Circle cx={15} cy={12} r={2.2} fill={color} />
          <Circle cx={7} cy={17} r={2.2} fill={color} />
        </>
      )}
    </Svg>
  );
}
