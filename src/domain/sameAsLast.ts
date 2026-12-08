import type { SetField, SetType, SetValues } from './types';

/**
 * Values for "same as last" on the set at `index`: the nearest earlier completed set of this
 * exercise (a warm-up only matches a warm-up), else last session's set (`prev`). Only the fields
 * the exercise uses, and only those with a value. RPE is never copied. Empty when nothing applies.
 */
export function sameAsLastPatch(
  fields: readonly SetField[],
  sets: readonly ({ setType: SetType; completed: boolean } & SetValues)[],
  index: number,
  prev: SetValues | null,
): Partial<SetValues> {
  const warm = sets[index]?.setType === 'warmup';
  let source: SetValues | null = null;
  for (let i = index - 1; i >= 0; i--) {
    if (sets[i].completed && (sets[i].setType === 'warmup') === warm) {
      source = sets[i];
      break;
    }
  }
  source = source ?? prev;
  const patch: Partial<SetValues> = {};
  if (!source) return patch;
  for (const field of fields) {
    const v = source[field];
    if (field !== 'rpe' && v != null) patch[field] = v;
  }
  return patch;
}
