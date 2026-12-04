import type { Theme } from './tokens';

export const titanium: Theme = {
  name: 'titanium',
  color: {
    bg: '#0c0c0e',
    text: '#ededf0',
    textDim: 'rgba(237,237,240,0.5)',
    accent: '#c9ccd6',
    accentInk: '#0c0c0e',
    glow: '#8fa3c8',
    signal: '#ff3b30',
    glassFill: 'rgba(255,255,255,0.05)',
    glassBorder: 'rgba(255,255,255,0.10)',
    glassFallback: 'rgba(22,22,26,.85)',
    gridLine: 'rgba(255,255,255,0.035)',
    rowDone: 'rgba(255,255,255,0.04)',
    lineStrong: 'rgba(255,255,255,0.22)',
    sheet: 'rgba(18,18,22,0.92)',
  },
  font: {
    display: 'BarlowCondensed_700Bold',
    displayHeavy: 'BarlowCondensed_800ExtraBold',
    ui: 'Inter_400Regular',
    uiBold: 'Inter_600SemiBold',
    mono: 'JetBrainsMono_500Medium',
  },
  radius: { sm: 6, md: 12, lg: 20, pill: 999 },
  chrome: ['#ffffff', '#d4d4da', '#7c7c86', '#e6e6ea'],
  chromeStops: [0, 0.42, 0.52, 1],
  glowOpacity: 0.25,
  blurIntensity: 16,
};
