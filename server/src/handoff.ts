/** Returns the URL to send the browser to after OAuth, or null when the target is not allowed. */
export function handoffTarget(target: string | null, trustedOrigins: string[]): string | null {
  if (!target) return null;
  let u: URL;
  try {
    u = new URL(target);
  } catch {
    return null;
  }
  const prod = process.env.NODE_ENV === 'production';
  if (u.protocol === 'liftwise:') return target;
  if (!prod && (u.protocol === 'exp:' || u.protocol === 'exp+liftwise:')) return target;
  if ((u.protocol === 'http:' || u.protocol === 'https:') && trustedOrigins.includes(u.origin)) return target;
  return null;
}
