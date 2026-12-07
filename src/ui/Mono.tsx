import React from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export function Mono({ children, style, testID, numberOfLines }: { children: React.ReactNode; style?: StyleProp<TextStyle>; testID?: string; numberOfLines?: number }) {
  const { color, font } = useTheme();
  return (
    <Text testID={testID} numberOfLines={numberOfLines} style={[{ fontFamily: font.mono, color: color.text, letterSpacing: 0.5 }, style]}>
      {children}
    </Text>
  );
}
