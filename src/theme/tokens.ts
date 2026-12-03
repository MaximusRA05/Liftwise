export interface Theme {
  name: string;
  color: {
    bg: string;
    text: string;
    textDim: string;
    accent: string;
    accentInk: string;
    glow: string;
    signal: string;
    glassFill: string;
    glassBorder: string;
    glassFallback: string;
    gridLine: string;
  };
  font: { display: string; displayHeavy: string; ui: string; uiBold: string; mono: string };
  radius: { sm: number; md: number; lg: number; pill: number };
  chrome: string[];
  chromeStops: number[];
  glowOpacity: number;
  blurIntensity: number;
}
