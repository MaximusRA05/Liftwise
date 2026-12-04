// Order math for the exercise picker's tray. Pure, no React. The functions marked 'worklet'
// also run on the UI thread inside the tray's drag gesture.

/** Returns a copy of `ids` with the item at `from` moved to `to`. Out-of-range `to` is clamped. */
export function move<T>(ids: readonly T[], from: number, to: number): T[] {
  'worklet';
  const next = ids.slice();
  if (from < 0 || from >= next.length) return next;
  const target = Math.max(0, Math.min(next.length - 1, to));
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item);
  return next;
}

/**
 * The slot a dragged chip lands in. `widths` are the chips' widths in their order before the
 * drag, laid out left to right with `gap` between them. The chip at `from` has moved `dx` px.
 * The target is the number of other chips whose centre lies left of the dragged chip's centre.
 */
export function targetIndex(from: number, dx: number, widths: readonly number[], gap: number): number {
  'worklet';
  if (from < 0 || from >= widths.length) return from;
  let left = 0;
  let draggedCentre = 0;
  const centres: number[] = [];
  for (let i = 0; i < widths.length; i++) {
    centres.push(left + widths[i] / 2);
    if (i === from) draggedCentre = left + widths[i] / 2 + dx;
    left += widths[i] + gap;
  }
  let to = 0;
  for (let j = 0; j < centres.length; j++) {
    if (j !== from && centres[j] < draggedCentre) to++;
  }
  return to;
}

/** Left edge of each chip when `ids` are laid out in order. Unmeasured chips count as 0 wide. */
export function slotLefts(ids: readonly string[], widths: Readonly<Record<string, number>>, gap: number): Record<string, number> {
  'worklet';
  const out: Record<string, number> = {};
  let left = 0;
  for (const id of ids) {
    out[id] = left;
    left += (widths[id] ?? 0) + gap;
  }
  return out;
}

/** Total width of chips laid out in a row: their widths plus a gap between each pair. */
export function rowWidth(ids: readonly string[], widths: Readonly<Record<string, number>>, gap: number): number {
  let total = 0;
  for (const id of ids) total += widths[id] ?? 0;
  return ids.length > 1 ? total + gap * (ids.length - 1) : total;
}

/** An exercise name without its trailing parenthesised equipment: `Bench Press (Barbell)` → `Bench Press`. */
export function shortName(name: string): string {
  const short = name.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return short || name;
}

/** Adds `id` at the end, or removes it if it is already picked. */
export function togglePick(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}
