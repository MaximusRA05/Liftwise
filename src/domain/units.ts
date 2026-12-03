import type { Unit } from './types';

const KG_PER_LB = 0.45359237;
const M_PER_MI = 1609.344;
const M_PER_KM = 1000;

/** Round to at most 2 decimals and drop trailing zeros. */
function trimNumber(x: number): string {
  return String(Math.round(x * 100) / 100);
}

export function toKg(value: number, unit: Unit): number {
  return unit === 'lb' ? value * KG_PER_LB : value;
}

export function fromKg(kg: number, unit: Unit): number {
  return unit === 'lb' ? kg / KG_PER_LB : kg;
}

export function formatWeight(kg: number, unit: Unit): string {
  return trimNumber(fromKg(kg, unit));
}

/** Formats meters as km (unit 'kg') or mi (unit 'lb'). */
export function formatDistance(m: number, unit: Unit): string {
  if (unit === 'lb') return `${trimNumber(m / M_PER_MI)} mi`;
  return `${trimNumber(m / M_PER_KM)} km`;
}

/** Display distance (km for unit kg, mi for unit lb) to stored meters. */
export function distanceToM(value: number, unit: Unit): number {
  return unit === 'lb' ? value * M_PER_MI : value * M_PER_KM;
}

/** Stored meters to display distance (km for unit kg, mi for unit lb). */
export function distanceFromM(m: number, unit: Unit): number {
  return unit === 'lb' ? m / M_PER_MI : m / M_PER_KM;
}

/** `m:ss`, or `h:mm:ss` from one hour. */
export function formatDuration(sec: number): string {
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}
