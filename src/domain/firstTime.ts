/** Returns a function that is true on its first call and false after that. */
export function createFirstTimeGate(): () => boolean {
  let used = false;
  return () => {
    if (used) return false;
    used = true;
    return true;
  };
}
