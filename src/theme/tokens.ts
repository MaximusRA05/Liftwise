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
    /** Faint row fill for a completed set. */
    rowDone: string;
    /** Outline of the active set row; unchecked checkbox border. */
    lineStrong: string;
    /** Darker glass for bottom sheets. */
    sheet: string;
  };
  font: { display: string; displayHeavy: string; ui: string; uiBold: string; mono: string };
  radius: { sm: number; md: number; lg: number; pill: number };
  chrome: string[];
  chromeStops: number[];
  /** Light brushed chrome for primary surfaces (DESIGN.md section 6a). */
  metal: {
    body: string[];
    bodyStops: number[];
    highlight: string;
    highlightOpacity: number;
    reflection: string;
    reflectionOpacity: number;
    rimDark: string;
    rimLight: string;
    grainLight: string;
    grainDark: string;
    ink: string;
    inkShadow: string;
  };
  glowOpacity: number;
  blurIntensity: number;
}
