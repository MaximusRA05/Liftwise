import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useDb } from '../../src/db/DbProvider';
import { getSettings, updateSettings, type Settings } from '../../src/db/repos/settings';
import { exportBackupFile, exportCsvFile } from '../../src/backup/exportData';
import { parseBackup, type BackupV1 } from '../../src/backup/format';
import { restoreBackup } from '../../src/backup/restore';
import { dialScale } from '../../src/domain/dialScale';
import { formatDuration } from '../../src/domain/units';
import { Dial } from '../../src/dial/Dial';
import { useTabBarSpace } from '../../src/navigation/GlassTabBar';
import { useTheme } from '../../src/theme/ThemeProvider';
import { ActionMenu } from '../../src/ui/ActionMenu';
import { Backdrop } from '../../src/ui/Backdrop';
import { ChromeText } from '../../src/ui/ChromeText';
import { FilterChip } from '../../src/ui/FilterChip';
import { Glass } from '../../src/ui/Glass';
import { GlossButton } from '../../src/ui/GlossButton';
import { Mono } from '../../src/ui/Mono';
import { useWorkout } from '../../src/workout/store';

const PLATE_STEPS = [0.5, 1, 1.25, 2.5];
const MIN_REST_SEC = 5;

/** Picks a backup file and returns its validated contents, or null when the user cancels. Throws on an invalid file. */
async function pickBackup(): Promise<BackupV1 | null> {
  // Any type: Android providers often report a saved .json as octet-stream. parseBackup rejects a wrong file.
  const result = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (result.canceled) return null;
  const text = await new File(result.assets[0].uri).text();
  const parsed = parseBackup(text);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.data;
}

export default function SettingsScreen() {
  const db = useDb();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const { color, font } = useTheme();
  const [s, setS] = useState<Settings>(() => getSettings(db));
  const [restOpen, setRestOpen] = useState(false);
  const [pending, setPending] = useState<BackupV1 | null>(null);
  const restScale = useMemo(() => dialScale('durationSec', s.unit), [s.unit]);
  const workoutInProgress = useWorkout((st) => st.workout !== null);

  const save = (patch: Partial<Settings>) => setS(updateSettings(db, patch));

  const report = (title: string, fn: () => Promise<void> | void) => {
    Promise.resolve()
      .then(fn)
      .catch((e: unknown) => Alert.alert(title, e instanceof Error ? e.message : 'Something went wrong.'));
  };

  const chooseBackup = () =>
    report('Restore', async () => {
      const data = await pickBackup();
      if (data) setPending(data);
    });

  const confirmRestore = (data: BackupV1) =>
    report('Restore', () => {
      restoreBackup(db, data);
      useWorkout.getState().load(db);
      setS(getSettings(db));
      Alert.alert('Restore', 'Your backup is restored.');
    });

  const section = (label: string) => (
    <Mono style={[styles.sectionLabel, { color: color.textDim }]}>{label}</Mono>
  );

  return (
    <Backdrop>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: tabSpace }]}
      >
        <ChromeText size={44}>SETTINGS</ChromeText>

        <Glass style={styles.card}>
          {section('UNITS')}
          <View style={styles.row}>
            <FilterChip testID="unit-kg" label="KG" selected={s.unit === 'kg'} onPress={() => save({ unit: 'kg' })} />
            <FilterChip testID="unit-lb" label="LB" selected={s.unit === 'lb'} onPress={() => save({ unit: 'lb' })} />
          </View>

          {section('DEFAULT REST')}
          <Pressable
            testID="rest-toggle"
            accessibilityRole="button"
            accessibilityLabel="Default rest time"
            onPress={() => setRestOpen((open) => !open)}
            style={styles.rowBetween}
          >
            <Text style={{ fontFamily: font.display, fontSize: 24, color: color.text, fontVariant: ['tabular-nums'] }}>
              {formatDuration(s.defaultRestSec)}
            </Text>
            <Mono style={{ fontSize: 12, color: color.textDim }}>{restOpen ? 'DONE' : 'ADJUST'}</Mono>
          </Pressable>
          {restOpen ? (
            <Dial
              testID="rest-dial"
              value={s.defaultRestSec}
              scale={restScale}
              haptics={s.haptics}
              format={formatDuration}
              onChange={(v) => save({ defaultRestSec: Math.max(MIN_REST_SEC, Math.round(v)) })}
            />
          ) : null}

          {section('PLATE STEP')}
          <View style={styles.row}>
            {PLATE_STEPS.map((step) => (
              <FilterChip
                key={step}
                testID={`plate-${step}`}
                label={`${step} KG`}
                selected={s.plateStepKg === step}
                onPress={() => save({ plateStepKg: step })}
              />
            ))}
          </View>

          {section('HAPTICS')}
          <View style={styles.row}>
            <FilterChip testID="haptics-on" label="ON" selected={s.haptics} onPress={() => save({ haptics: true })} />
            <FilterChip testID="haptics-off" label="OFF" selected={!s.haptics} onPress={() => save({ haptics: false })} />
          </View>
        </Glass>

        <Glass style={styles.card}>
          {section('BACKUP')}
          <Text style={[styles.hint, { fontFamily: font.ui, color: color.textDim }]}>
            Backups hold every exercise, routine and finished workout. The workout in progress is not included.
          </Text>
          <GlossButton
            testID="export-backup"
            label="EXPORT BACKUP (.JSON)"
            onPress={() => report('Export', () => exportBackupFile(db, Date.now()))}
          />
          {workoutInProgress ? (
            <Text testID="export-backup-note" style={[styles.hint, { fontFamily: font.ui, color: color.textDim }]}>
              The workout in progress is not included until you finish it.
            </Text>
          ) : null}
          <View style={styles.gap} />
          <GlossButton
            testID="export-csv"
            label="EXPORT CSV"
            variant="ghost"
            onPress={() => report('Export', () => exportCsvFile(db, s.unit, Date.now()))}
          />
          <View style={styles.gap} />
          <GlossButton testID="restore-backup" label="RESTORE FROM BACKUP" variant="ghost" onPress={chooseBackup} />
        </Glass>
      </ScrollView>

      <ActionMenu
        testID="restore-confirm"
        visible={pending !== null}
        title="This replaces all data on this phone"
        actions={pending ? [{ label: 'Restore', destructive: true, onPress: () => confirmRestore(pending) }] : []}
        onClose={() => setPending(null)}
      />
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    gap: 12,
  },
  card: {
    padding: 12,
    gap: 8,
  },
  sectionLabel: {
    fontSize: 11,
    marginTop: 8,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
  },
  gap: {
    height: 8,
  },
});
