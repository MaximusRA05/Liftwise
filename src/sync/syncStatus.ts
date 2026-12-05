/** "Synced just now", "Synced 5 min ago", ... for the Account section. Pure, so it is tested. */
export function syncStatusLine(lastSyncAt: number | null, now: number, lastError: string | null): string {
  if (lastError) return lastError;
  if (lastSyncAt === null) return 'Not synced yet';
  const min = Math.floor(Math.max(0, now - lastSyncAt) / 60_000);
  if (min < 1) return 'Synced just now';
  if (min < 60) return `Synced ${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Synced ${h} h ago`;
  const d = Math.floor(h / 24);
  return `Synced ${d} d ago`;
}
