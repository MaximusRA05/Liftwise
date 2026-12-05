import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import { useDb } from '../src/db/DbProvider';
import { useAccount } from '../src/sync/useAccount';
import { useTheme } from '../src/theme/ThemeProvider';

/** Web only: the server's /mobile-auth page redirects here with the session token. Native handles the result in-app. */
export default function AuthCallback() {
  const db = useDb();
  const { color } = useTheme();
  useEffect(() => {
    if (Platform.OS !== 'web') {
      router.replace('/(tabs)');
      return;
    }
    void useAccount
      .getState()
      .completeGoogleCallback(db, window.location.href)
      .then(() => {
        if (useAccount.getState().status === 'signedIn') router.replace('/(tabs)/settings');
        else router.replace({ pathname: '/sign-in', params: { fromCallback: '1' } });
      });
  }, [db]);
  return <View style={{ flex: 1, backgroundColor: color.bg }} />;
}
