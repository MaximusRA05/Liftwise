import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  BarlowCondensed_700Bold,
  BarlowCondensed_800ExtraBold,
} from '@expo-google-fonts/barlow-condensed';
import { Inter_400Regular, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { ThemeProvider, useTheme } from '../src/theme/ThemeProvider';
import { titanium } from '../src/theme/titanium';
import { openDb } from '../src/db/client';
import { DbProvider } from '../src/db/DbProvider';
import migrations from '../drizzle/migrations';

function MigrationError({ message }: { message: string }) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: theme.color.bg }}>
      <Text style={{ color: theme.color.text, fontFamily: theme.font.ui }}>
        Database setup failed: {message}
      </Text>
    </View>
  );
}

export default function RootLayout() {
  const [db] = useState(() => openDb());
  const migration = useMigrations(db, migrations);

  const [loaded, error] = useFonts({
    BarlowCondensed_700Bold,
    BarlowCondensed_800ExtraBold,
    Inter_400Regular,
    Inter_600SemiBold,
    JetBrainsMono_500Medium,
  });

  useEffect(() => {
    if (error) console.warn('Font load failed; using system fonts', error);
  }, [error]);

  if (migration.error) {
    return (
      <ThemeProvider theme={titanium}>
        <MigrationError message={migration.error.message} />
      </ThemeProvider>
    );
  }

  // Render nothing until migrations have run, so no screen ever reads an unmigrated schema.
  if (!migration.success) return null;

  // Continue on font error so the app never hangs; the theme falls back to system fonts.
  if (!loaded && !error) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider theme={titanium}>
        <DbProvider db={db}>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
          </Stack>
        </DbProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
