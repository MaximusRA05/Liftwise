import { Platform } from 'react-native';
import { getRandomBytes } from 'expo-crypto';

const KEY = 'lw_google_nonce';
let memory: string | null = null;

/** Creates a nonce and remembers it: sessionStorage on web (the page reloads), memory on native. */
export function newPendingNonce(): string {
  const n = Array.from(getRandomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
  if (Platform.OS === 'web' && typeof sessionStorage !== 'undefined') sessionStorage.setItem(KEY, n);
  else memory = n;
  return n;
}

export function pendingNonce(): string | null {
  if (Platform.OS === 'web' && typeof sessionStorage !== 'undefined') return sessionStorage.getItem(KEY);
  return memory;
}

export function clearPendingNonce(): void {
  if (Platform.OS === 'web' && typeof sessionStorage !== 'undefined') sessionStorage.removeItem(KEY);
  memory = null;
}
