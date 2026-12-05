import { Platform } from 'react-native';
import { googleOutcome, type GoogleOutcome } from './signInFlow';

type NativeGoogleSignin = typeof import('@react-native-google-signin/google-signin');

// Loaded lazily and only on Android, so web and jest never touch the native module.
function loadNative(): NativeGoogleSignin | null {
  if (Platform.OS !== 'android') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-google-signin/google-signin') as NativeGoogleSignin;
  } catch {
    return null;
  }
}

/** Android account picker. Resolves to an ID token, or the outcome to report (cancelled, error...). */
export async function getGoogleIdToken(): Promise<{ idToken: string } | GoogleOutcome> {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const native = loadNative();
  if (!webClientId || !native) return 'notConfigured';
  const { GoogleSignin } = native;
  GoogleSignin.configure({ webClientId });
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    await GoogleSignin.signOut().catch(() => null); // always show the account picker
    const result = await GoogleSignin.signIn();
    if (result.type !== 'success') return 'cancelled';
    if (!result.data.idToken) return { error: 'Google did not return an ID token.' };
    return { idToken: result.data.idToken };
  } catch (e) {
    return googleOutcome((e as { code?: unknown })?.code);
  }
}
