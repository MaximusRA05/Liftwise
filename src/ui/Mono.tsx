import React from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export function Mono({ children, style, testID }: { children: React.ReactNode; style?: StyleProp<TextStyle>; testID?: string }) {
  const { color, font } = useTheme();
  return (
    <Text testID={testID} style={[{ fontFamily: font.mono, color: color.text, letterSpacing: 0.5 }, style]}>
      {children}
    </Text>
  );
}
