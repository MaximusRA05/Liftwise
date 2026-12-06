import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDb } from '../../src/db/DbProvider';
import { MUSCLES, getExercise, listExercises, muscleCounts, type Exercise } from '../../src/db/repos/exercises';
import { getSettings } from '../../src/db/repos/settings';
import { move, togglePick } from '../../src/domain/pickOrder';
import { ExerciseCard } from '../../src/exercises/ExerciseCard';
import { PICK_BAR_SPACE, PickBar } from '../../src/exercises/PickTray';
import { usePickStore } from '../../src/exercises/pickStore';
import { goBack } from '../../src/navigation/goBack';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Backdrop } from '../../src/ui/Backdrop';
import { ChromeText } from '../../src/ui/ChromeText';
import { FilterChip } from '../../src/ui/FilterChip';
import { Glass } from '../../src/ui/Glass';
import { GlossButton } from '../../src/ui/GlossButton';

const MAX_WIDTH = 440;
const GAP = 10;

// Browse the library, or with mode=pick, pick exercises in order and return their ids to the
// caller via usePickStore (see src/exercises/pickStore.ts). A two-column grid of animated demos
// with muscle chips on top; search covers every exercise. Browse mode opens the detail screen on tap;
// pick mode toggles the pick and offers an info button for the detail.
export default function ExerciseLibraryScreen() {
  const db = useDb();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { color, font, radius } = useTheme();
  const { mode, target } = useLocalSearchParams<{ mode?: string; target?: string }>();
  const picking = mode === 'pick';
  const setPick = usePickStore((s) => s.setPick);
  const takeRequested = usePickStore((s) => s.takeRequested);

  const [search, setSearch] = useState('');
  const [muscle, setMuscle] = useState<string | null>(null);
  const [picked, setPicked] = useState<Exercise[]>([]);
  const [rows, setRows] = useState<Exercise[]>(() => listExercises(db));
  const [counts, setCounts] = useState<Record<string, number>>(() => muscleCounts(db));
  const [haptics, setHaptics] = useState(() => getSettings(db).haptics);

  const total = useMemo(() => Object.values(counts).reduce((a, b) => a + b, 0), [counts]);

  // Re-read on focus so exercises created on the new-exercise screen appear, and on every filter change.
  useFocusEffect(
    useCallback(() => {
      setRows(listExercises(db, { search, muscle: muscle ?? undefined }));
    }, [db, search, muscle]),
  );
  useFocusEffect(
    useCallback(() => {
      setCounts(muscleCounts(db));
      setHaptics(getSettings(db).haptics);
    }, [db]),
  );
  // The detail screen's "Add" button asks the picker to pick an exercise.
  useFocusEffect(
    useCallback(() => {
      const id = takeRequested();
      const ex = id ? getExercise(db, id) : null;
      if (ex) setPicked((prev) => (prev.some((p) => p.id === ex.id) ? prev : [...prev, ex]));
    }, [db, takeRequested]),
  );

  const toggle = useCallback((ex: Exercise) => {
    setPicked((prev) => {
      const byId = new Map([...prev, ex].map((e) => [e.id, e] as const));
      return togglePick(
        prev.map((e) => e.id),
        ex.id,
      ).map((id) => byId.get(id)!);
    });
  }, []);
  const openDetail = useCallback(
    (ex: Exercise) => router.push({ pathname: '/exercises/[id]', params: { id: ex.id, mode: picking ? 'pick' : 'browse' } }),
    [router, picking],
  );
  const onCardPress = picking ? toggle : openDetail;
  const removePick = useCallback((id: string) => setPicked((prev) => prev.filter((e) => e.id !== id)), []);
  const movePick = useCallback((from: number, to: number) => setPicked((prev) => move(prev, from, to)), []);

  const confirmPick = () => {
    if (picked.length === 0) return;
    setPick(
      target ?? '',
      picked.map((e) => e.id),
    );
    goBack();
  };

  const positions = useMemo(() => new Map(picked.map((e, i) => [e.id, i + 1])), [picked]);
  const trayItems = useMemo(() => picked.map((e) => ({ id: e.id, name: e.name })), [picked]);
  const muscleChips = useMemo(() => MUSCLES.filter((m) => (counts[m] ?? 0) > 0), [counts]);

  const renderCard = useCallback(
    ({ item }: { item: Exercise }) => (
      <View style={styles.cell}>
        <ExerciseCard exercise={item} picking={picking} position={positions.get(item.id) ?? null} onPress={onCardPress} onInfo={openDetail} />
      </View>
    ),
    [picking, positions, onCardPress, openDetail],
  );

  const showBar = picking && picked.length > 0;

  return (
    <Backdrop>
      <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
        <View style={styles.header}>
          <GlossButton label="← Back" variant="ghost" onPress={() => goBack()} testID="exercises-back" />
          <GlossButton label="+ New" variant="ghost" onPress={() => router.push('/exercises/new')} testID="exercises-new" />
        </View>

        <Animated.View entering={FadeIn.duration(180)} style={styles.view}>
          <View style={styles.titleWrap}>
            <ChromeText size={40}>{picking ? 'Pick exercises' : 'Exercises'}</ChromeText>
          </View>

          <Glass style={[styles.searchBox, { borderRadius: radius.md }]}>
            <SearchIcon color={color.textDim} />
            <TextInput
              testID="exercises-search"
              value={search}
              onChangeText={setSearch}
              placeholder={`Search ${total} exercises`}
              placeholderTextColor={color.textDim}
              autoCorrect={false}
              autoCapitalize="none"
              style={[styles.input, { fontFamily: font.ui, color: color.text }]}
            />
          </Glass>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={styles.chipRow}>
            <FilterChip label="All" testID="muscle-chip-all" selected={muscle === null} onPress={() => setMuscle(null)} />
            {muscleChips.map((m) => (
              <FilterChip key={m} label={m} testID={`muscle-chip-${m}`} selected={muscle === m} onPress={() => setMuscle(muscle === m ? null : m)} />
            ))}
          </ScrollView>

          <FlatList
            showsVerticalScrollIndicator={false}
            style={styles.list}
            data={rows}
            numColumns={2}
            columnWrapperStyle={styles.columns}
            keyExtractor={(item) => item.id}
            renderItem={renderCard}
            initialNumToRender={8}
            maxToRenderPerBatch={6}
            windowSize={5}
            removeClippedSubviews
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={[styles.empty, { fontFamily: font.ui, color: color.textDim }]}>No match. Tap + NEW to create it.</Text>}
            contentContainerStyle={{ paddingBottom: (showBar ? PICK_BAR_SPACE : 24) + insets.bottom }}
          />
        </Animated.View>
      </View>

      {picking ? <PickBar items={trayItems} onRemove={removePick} onMove={movePick} onAdd={confirmPick} haptics={haptics} bottomInset={insets.bottom} /> : null}
    </Backdrop>
  );
}

/** Magnifier line icon, 24px grid, stroke 1.8, round caps (DESIGN.md §6). */
function SearchIcon({ color }: { color: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round">
      <Circle cx={11} cy={11} r={7} />
      <Path d="M20 20l-4-4" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingHorizontal: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  view: { flex: 1 },
  titleWrap: { marginTop: 12 },
  searchBox: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12 },
  input: { flex: 1, paddingRight: 12, paddingVertical: 12, fontSize: 14 },
  chips: { flexGrow: 0 },
  chipRow: { paddingTop: 10, paddingBottom: 10 },
  list: { flex: 1 },
  columns: { gap: GAP, marginBottom: GAP },
  cell: { flex: 1, maxWidth: '50%' },
  empty: { textAlign: 'center', marginTop: 32, fontSize: 13 },
});
