export interface GrainLine {
  y: number;
  opacity: number;
  /** true = white streak, false = dark streak. */
  light: boolean;
}

// Small seeded PRNG so the grain is stable across renders.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Horizontal brush streaks for a surface of `height` px, `density` lines per px. */
export function grainLines(seed: number, height: number, density = 0.8): GrainLine[] {
  if (!(height > 0)) return [];
  const rand = mulberry32(seed);
  const count = Math.round(height * density);
  const lines: GrainLine[] = [];
  for (let i = 0; i < count; i++) {
    lines.push({
      y: rand() * height,
      opacity: 0.02 + rand() * 0.1,
      // Alternating keeps a steady light/dark mix.
      light: i % 2 === 0,
    });
  }
  return lines.sort((p, q) => p.y - q.y);
}
