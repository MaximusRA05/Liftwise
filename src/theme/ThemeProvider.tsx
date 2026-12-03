import React, { createContext, useContext } from 'react';
import { titanium } from './titanium';
import type { Theme } from './tokens';

const ThemeContext = createContext<Theme>(titanium);

export function ThemeProvider({ theme = titanium, children }: { theme?: Theme; children: React.ReactNode }) {
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
