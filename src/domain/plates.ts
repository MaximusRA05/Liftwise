import type { Unit } from './types';

export const KG_PLATES: readonly number[] = [25, 20, 15, 10, 5, 2.5, 1.25];
export const LB_PLATES: readonly number[] = [45, 35, 25, 10, 5, 2.5];
export const KG_BAR = 20;
export const LB_BAR = 45;

export interface PlateLoad {
  /** Plates for ONE side, heaviest first. */
  plates: number[];
  /** Weight per side that the available plates cannot make (same units as the input). */
  remainder: number;
}

/**
 * Greedy plate list for one side of the bar. `total` includes the bar. Returns null below the bar.
 * All values are in one unit (kg or lb), chosen by the caller through `barKg` / `available`.
 */
export function platesPerSide(
  total: number,
  barKg: number = KG_BAR,
  available: readonly number[] = KG_PLATES,
): PlateLoad | null {
  if (!Number.isFinite(total) || total < barKg - 1e-9) return null;
  let rest = (total - barKg) / 2;
  const plates: number[] = [];
  for (const p of [...available].sort((a, b) => b - a)) {
    while (rest >= p - 1e-9) {
      plates.push(p);
      rest -= p;
    }
  }
  return { plates, remainder: Math.abs(rest) < 1e-9 ? 0 : Math.round(rest * 1000) / 1000 };
}

/** Bar and plate set for a display unit. */
export function plateSetFor(unit: Unit): { bar: number; plates: readonly number[] } {
  return unit === 'lb' ? { bar: LB_BAR, plates: LB_PLATES } : { bar: KG_BAR, plates: KG_PLATES };
}

/** Mono caption under the bar: `PER SIDE: 25 + 5`, `EMPTY BAR · 20 KG`, or null below the bar. */
export function plateCaption(totalDisplay: number, unit: Unit): string | null {
  const { bar, plates } = plateSetFor(unit);
  const load = platesPerSide(totalDisplay, bar, plates);
  if (!load) return null;
  const u = unit === 'lb' ? 'LB' : 'KG';
  if (load.plates.length === 0) return load.remainder > 0 ? `PER SIDE: ${load.remainder} ${u} (NO PLATE)` : `EMPTY BAR · ${bar} ${u}`;
  const list = load.plates.join(' + ');
  return load.remainder > 0 ? `PER SIDE: ${list} · ${load.remainder} ${u} SHORT` : `PER SIDE: ${list}`;
}

/** Text for the header's delta vs last session. `delta` null when there is no previous set. */
export function deltaLabel(delta: number | null): string | null {
  if (delta === null) return null;
  if (Math.abs(delta) < 1e-9) return 'SAME AS LAST';
  const t = String(Math.round(Math.abs(delta) * 100) / 100);
  return `${delta > 0 ? '+' : '−'}${t} VS LAST`;
}
