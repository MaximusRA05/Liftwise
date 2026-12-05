import React, { useEffect, useMemo, useState } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
import { ChipGroup } from '../../src/ui/ChipGroup';
import { Glass } from '../../src/ui/Glass';
import { GlossButton } from '../../src/ui/GlossButton';
import { Mono } from '../../src/ui/Mono';
import { LIQUID_EASE, LIQUID_MS } from '../../src/ui/liquid';
import { syncStatusLine } from '../../src/sync/syncStatus';
import { useAccount } from '../../src/sync/useAccount';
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

/**
 * Animates its height between 0 and its content's height (LIQUID_MS), clipping the content. The
 * content mounts on first open and then stays mounted, so closing never unmounts it abruptly.
 */
function Expand({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [contentH, setContentH] = useState(0);
  const [everOpen, setEverOpen] = useState(open);
  const h = useSharedValue(0);
  if (open && !everOpen) setEverOpen(true);
  useEffect(() => {
    h.value = withTiming(open ? contentH : 0, { duration: LIQUID_MS, easing: LIQUID_EASE });
  }, [open, contentH, h]);
  const style = useAnimatedStyle(() => ({ height: h.value, opacity: contentH > 0 ? h.value / contentH : 0 }));
  return (
    <Animated.View style={[styles.expand, style]} pointerEvents={open ? 'auto' : 'none'}>
      <View style={styles.expandInner} onLayout={(e) => setContentH(e.nativeEvent.layout.height)}>
        {everOpen ? children : null}
      </View>
    </Animated.View>
  );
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

  const account = useAccount();
  // Wall clock for the "Synced N min ago" line; ticks so it ages while the screen stays open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const submit = (mode: 'signIn' | 'signUp') => {
    if (!email.includes('@')) return setFormError('Enter a valid email.');
    if (password.length < 8) return setFormError('The password needs at least 8 characters.');
    setFormError(null);
    void useAccount.getState()[mode](db, email, password).then(() => setPassword(''));
  };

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
          <ChipGroup
            testIDPrefix="unit"
            options={[
              { value: 'kg', label: 'KG' },
              { value: 'lb', label: 'LB' },
            ]}
            value={s.unit}
            onChange={(unit) => save({ unit })}
          />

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
          <Expand open={restOpen}>
            <Dial
              testID="rest-dial"
              value={s.defaultRestSec}
              scale={restScale}
              haptics={s.haptics}
              format={formatDuration}
              onChange={(v) => save({ defaultRestSec: Math.max(MIN_REST_SEC, Math.round(v)) })}
            />
          </Expand>

          {section('PLATE STEP')}
          <ChipGroup
            testIDPrefix="plate"
            options={PLATE_STEPS.map((step) => ({ value: step, label: `${step} KG` }))}
            value={s.plateStepKg}
            onChange={(step) => save({ plateStepKg: step })}
          />

          {section('HAPTICS')}
          <ChipGroup
            testIDPrefix="haptics"
            options={[
              { value: 'on', label: 'ON' },
              { value: 'off', label: 'OFF' },
            ]}
            value={s.haptics ? 'on' : 'off'}
            onChange={(v) => save({ haptics: v === 'on' })}
          />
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

        <Glass style={styles.card}>
          {section('ACCOUNT')}
          {account.status === 'signedIn' ? (
            <>
              <Text testID="account-email" style={{ fontFamily: font.uiBold, fontSize: 15, color: color.text }}>
                {account.user?.email}
              </Text>
              <Text testID="account-status" style={[styles.hint, { fontFamily: font.ui, color: color.textDim }]}>
                {account.syncing ? 'Syncing...' : syncStatusLine(account.lastSyncAt, now, account.lastError)}
              </Text>
              <GlossButton
                testID="sync-now"
                label="SYNC NOW"
                disabled={account.syncing || workoutInProgress}
                onPress={() => void account.syncNow(db)}
              />
              {workoutInProgress ? (
                <Text style={[styles.hint, { fontFamily: font.ui, color: color.textDim }]}>
                  Sync waits until the workout in progress is finished.
                </Text>
              ) : null}
              <View style={styles.gap} />
              <GlossButton testID="sign-out" label="SIGN OUT" variant="ghost" onPress={() => void account.signOut()} />
              <View style={styles.gap} />
              <GlossButton
                testID="delete-account"
                label="DELETE ACCOUNT"
                variant="ghost"
                onPress={() => setConfirmDelete(true)}
              />
            </>
          ) : (
            <>
              <Text style={[styles.hint, { fontFamily: font.ui, color: color.textDim }]}>
                An account keeps a cloud copy of your workouts and restores them on a new phone.
              </Text>
              {([email, password] as const).map((field) => (
                <Glass key={field} style={styles.field}>
                  <TextInput
                    testID={`account-${field}`}
                    value={field === 'email' ? email : password}
                    onChangeText={field === 'email' ? setEmail : setPassword}
                    placeholder={field === 'email' ? 'Email' : 'Password (8+ characters)'}
                    placeholderTextColor={color.textDim}
                    secureTextEntry={field === 'password'}
                    keyboardType={field === 'email' ? 'email-address' : 'default'}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[styles.input, { fontFamily: font.ui, color: color.text }]}
                  />
                </Glass>
              ))}
              {formError || account.lastError ? (
                <Text testID="account-error" style={[styles.hint, { fontFamily: font.ui, color: color.textDim }]}>
                  {formError ?? account.lastError}
                </Text>
              ) : null}
              <GlossButton
                testID="sign-in"
                label="SIGN IN"
                disabled={account.busy || account.status === 'loading'}
                onPress={() => submit('signIn')}
              />
              <View style={styles.gap} />
              <GlossButton
                testID="sign-up"
                label="CREATE ACCOUNT"
                variant="ghost"
                disabled={account.busy || account.status === 'loading'}
                onPress={() => submit('signUp')}
              />
            </>
          )}
        </Glass>
      </ScrollView>

      <ActionMenu
        testID="delete-confirm"
        visible={confirmDelete}
        title="DELETE ACCOUNT?"
        message="This deletes your account and the cloud copy of your workouts. The data on this phone stays."
        cancelLabel="Keep"
        actions={[{ label: 'Delete account', destructive: true, onPress: () => void account.deleteAccount(db) }]}
        onClose={() => setConfirmDelete(false)}
      />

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
  expand: {
    overflow: 'hidden',
  },
  expandInner: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
  },
  field: {
    paddingHorizontal: 12,
  },
  input: {
    fontSize: 15,
    paddingVertical: 10,
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
  },
  gap: {
    height: 8,
  },
});
