const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** First letter not already used as a superset group in this workout. */
export function nextGroupLetter(used: (string | null)[]): string {
  const taken = new Set(used);
  const letter = [...LETTERS].find((l) => !taken.has(l));
  if (!letter) throw new Error('no superset letters left');
  return letter;
}

/** Display letters for groups, numbered in the order each group first appears. Keys are the stored group ids. */
export function groupLabels(exs: { supersetGroup: string | null }[]): Map<string, string> {
  const labels = new Map<string, string>();
  for (const ex of exs) {
    if (ex.supersetGroup && !labels.has(ex.supersetGroup)) {
      labels.set(ex.supersetGroup, LETTERS[labels.size]);
    }
  }
  return labels;
}
