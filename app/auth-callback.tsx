import { useEffect } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useDb } from '../src/db/DbProvider';
import { useAccount } from '../src/sync/useAccount';
import { useTheme } from '../src/theme/ThemeProvider';

/** Web only: the server's /mobile-auth page redirects here with the session token. */
export default function AuthCallback() {
  const db = useDb();
  const { color } = useTheme();
  useEffect(() => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    void useAccount
      .getState()
      .completeGoogleCallback(db, url)
      .then(() => router.replace('/(tabs)/settings'));
  }, [db]);
  return <View style={{ flex: 1, backgroundColor: color.bg }} />;
}
