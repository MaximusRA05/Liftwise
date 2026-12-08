import type { SetField, Unit } from './types';
import { distanceFromM, distanceToM, fromKg, toKg } from './units';

/** Stored value (kg, seconds, meters) to the display units of a dial or ruler. */
export function toDisplay(field: SetField, stored: number, unit: Unit): number {
  switch (field) {
    case 'kg':
      return fromKg(stored, unit);
    case 'distanceM':
      return distanceFromM(stored, unit);
    default:
      return stored;
  }
}

/** Display value back to the stored units that updateSet expects. */
export function toStorage(field: SetField, display: number, unit: Unit): number {
  switch (field) {
    case 'kg':
      return toKg(display, unit);
    case 'distanceM':
      return distanceToM(display, unit);
    default:
      return display;
  }
}
