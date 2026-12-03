import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDb } from '../../src/db/DbProvider';
import { formatDuration } from '../../src/domain/units';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Backdrop } from '../../src/ui/Backdrop';
import { ChromeText } from '../../src/ui/ChromeText';
import { Glass } from '../../src/ui/Glass';
import { GlossButton } from '../../src/ui/GlossButton';
import { Mono } from '../../src/ui/Mono';
import { useWorkout } from '../../src/workout/store';

export default function TrainScreen() {
  const db = useDb();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const workout = useWorkout((s) => s.workout);
  const start = useWorkout((s) => s.start);

  const open = () => router.push('/workout');

  return (
    <Backdrop>
      <View style={[styles.screen, { paddingTop: insets.top + 16 }]}>
        <ChromeText size={44}>TRAIN</ChromeText>

        {workout ? (
          <ResumeBanner name={workout.name} startedAt={workout.startedAt} onResume={open} />
        ) : (
          <GlossButton
            label="Start empty workout"
            onPress={() => {
              start(db, {});
              open();
            }}
            testID="start-empty-workout"
          />
        )}

        {/* Routine list (Task 13) goes here. */}
      </View>
    </Backdrop>
  );
}

/** Shown while a workout is unfinished, so a killed app resumes where it left off. */
function ResumeBanner({ name, startedAt, onResume }: { name: string; startedAt: number; onResume: () => void }) {
  const { color, font } = useTheme();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <Glass style={styles.banner} testID="resume-banner">
      <Text style={{ fontFamily: font.display, fontSize: 24, color: color.text }}>{name}</Text>
      <View style={styles.bannerRow}>
        <View style={styles.rec}>
          <View style={[styles.dot, { backgroundColor: color.signal }]} />
          <Mono>{`REC ${formatDuration(Math.max(0, (now - startedAt) / 1000))}`}</Mono>
        </View>
        <GlossButton label="Resume" onPress={onResume} testID="resume-workout" />
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingHorizontal: 16,
    gap: 16,
  },
  banner: {
    padding: 16,
    gap: 12,
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rec: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
