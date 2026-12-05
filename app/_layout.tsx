import { useEffect, useState } from 'react';
import { AppState, Platform, Text, View } from 'react-native';
import { DarkTheme, router, Stack, ThemeProvider as NavThemeProvider } from 'expo-router';
import { openDatabaseAsync } from 'expo-sqlite';
import { useFonts } from 'expo-font';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { FadeIn, ReduceMotion, ReducedMotionConfig } from 'react-native-reanimated';
import {
  BarlowCondensed_700Bold,
  BarlowCondensed_800ExtraBold,
} from '@expo-google-fonts/barlow-condensed';
import { Inter_400Regular, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { ThemeProvider, useTheme } from '../src/theme/ThemeProvider';
import { titanium } from '../src/theme/titanium';
import { LaunchSkeleton } from '../src/ui/LaunchSkeleton';
import { openDb, type Db } from '../src/db/client';
import { DbProvider } from '../src/db/DbProvider';
import { seedExercises } from '../src/db/seed';
import { useWorkout } from '../src/workout/store';
import { useAccount } from '../src/sync/useAccount';
import { shouldOfferSignIn } from '../src/sync/signInFlow';
import { getSignInOffered, setSignInOffered } from '../src/sync/state';
import migrations from '../drizzle/migrations';

// Signs the account back in at launch, then syncs at launch and whenever the app returns to the foreground.
function SyncTriggers({ db }: { db: Db }) {
  useEffect(() => {
    const { restore, syncNow } = useAccount.getState();
    void restore(db).then(() => {
      // Offer sign-in once per device. The flag is set when shown, so killing the app on it never nags.
      const { status } = useAccount.getState();
      if (useWorkout.getState().workout === null && shouldOfferSignIn(status, getSignInOffered(db))) {
        setSignInOffered(db);
        router.push('/sign-in');
      }
      return syncNow(db);
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void useAccount.getState().syncNow(db);
    });
    return () => sub.remove();
  }, [db]);
  return null;
}

function ErrorScreen({ title, message }: { title: string; message: string }) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: theme.color.bg }}>
      <Text style={{ color: theme.color.text, fontFamily: theme.font.uiBold, marginBottom: 8 }}>{title}</Text>
      <Text style={{ color: theme.color.textDim, fontFamily: theme.font.ui }}>{message}</Text>
    </View>
  );
}

// Seeds once, during its first render, so the seed exists before any screen queries it.
// Mounted only after migrations succeed. seedExercises is idempotent, so later launches only check ids.
// A failed seed shows an error screen instead of crashing the app.
function SeedOnce({ db, children }: { db: Db; children: React.ReactNode }) {
  const [seedError] = useState<Error | null>(() => {
    try {
      seedExercises(db);
      return null;
    } catch (e) {
      return e instanceof Error ? e : new Error(String(e));
    }
  });
  // Runs after the seed. A workout left unfinished (app killed mid-session) comes back here.
  const [restoreError] = useState<Error | null>(() => {
    if (seedError) return null;
    try {
      useWorkout.getState().load(db);
      return null;
    } catch (e) {
      return e instanceof Error ? e : new Error(String(e));
    }
  });
  if (seedError) return <ErrorScreen title="Could not load exercises" message={seedError.message} />;
  if (restoreError) return <ErrorScreen title="Could not restore the active workout" message={restoreError.message} />;
  return <>{children}</>;
}

// Dark navigation theme: no light navigator container can show behind a screen change.
function NavTheme({ children }: { children: React.ReactNode }) {
  const { color } = useTheme();
  const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: color.bg, card: color.bg } };
  return <NavThemeProvider value={theme}>{children}</NavThemeProvider>;
}

// Runs migrations against the opened database. Shows the launch skeleton until they succeed,
// so no screen ever reads an unmigrated schema.
function MigratedApp({ db }: { db: Db }) {
  const migration = useMigrations(db, migrations);

  if (migration.error) {
    return (
      <ThemeProvider theme={titanium}>
        <ErrorScreen title="Database migration failed" message={migration.error.message} />
      </ThemeProvider>
    );
  }
  if (!migration.success) return <LaunchSkeleton />;

  return (
    <SeedOnce db={db}>
      <DbProvider db={db}>
        <SyncTriggers db={db} />
        <Animated.View entering={FadeIn.duration(200)} style={{ flex: 1 }}>
          <NavTheme>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="workout" options={{ presentation: 'fullScreenModal' }} />
              <Stack.Screen name="sign-in" options={{ presentation: 'modal' }} />
              <Stack.Screen name="auth-callback" />
            </Stack>
          </NavTheme>
        </Animated.View>
      </DbProvider>
    </SeedOnce>
  );
}

function tryOpenDb(): { db: Db } | { error: Error } {
  try {
    return { db: openDb() };
  } catch (e) {
    return { error: e instanceof Error ? e : new Error(String(e)) };
  }
}

export default function RootLayout() {
  const [opened, setOpened] = useState<{ db: Db } | { error: Error } | null>(() =>
    Platform.OS === 'web' ? null : tryOpenDb(),
  );

  // On web the SQLite worker must finish loading before the sync API works.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    openDatabaseAsync('liftwise.db')
      .then(() => setOpened(tryOpenDb()))
      .catch((e) => setOpened({ error: e instanceof Error ? e : new Error(String(e)) }));
  }, []);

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

  // Until the DB (web) and fonts are ready, show the launch skeleton instead of a blank screen.
  // Motion is part of the product (DESIGN.md §5): play it even when the OS asks for reduced motion.
  const skeleton = (
    <ThemeProvider theme={titanium}>
      <ReducedMotionConfig mode={ReduceMotion.Never} />
      <LaunchSkeleton />
    </ThemeProvider>
  );

  if (!opened) return skeleton;
  if ('error' in opened) {
    return (
      <ThemeProvider theme={titanium}>
        <ErrorScreen title="Could not open the database" message={opened.error.message} />
      </ThemeProvider>
    );
  }

  // Continue on font error so the app never hangs; the theme falls back to system fonts.
  if (!loaded && !error) return skeleton;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ReducedMotionConfig mode={ReduceMotion.Never} />
      <ThemeProvider theme={titanium}>
        <MigratedApp db={opened.db} />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
