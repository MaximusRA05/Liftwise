const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar date of a timestamp, e.g. 2026-12-03. */
export function formatWorkoutDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
