import React, { useCallback, useMemo, useState } from 'react';
import { BackHandler, FlatList, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDb } from '../../src/db/DbProvider';
import type { Db } from '../../src/db/client';
import { MUSCLES, equipmentFor, listExercises, muscleCounts, type Exercise, type ExerciseQuery } from '../../src/db/repos/exercises';
import { lastTopSets, recentExercises } from '../../src/db/repos/progress';
import { getSettings } from '../../src/db/repos/settings';
import { move, togglePick } from '../../src/domain/pickOrder';
import { formatPrev } from '../../src/domain/setDisplay';
import type { SetValues, Unit } from '../../src/domain/types';
import { ExerciseRow } from '../../src/exercises/ExerciseRow';
import { MuscleTile } from '../../src/exercises/MuscleTile';
import { PICK_BAR_SPACE, PickBar } from '../../src/exercises/PickTray';
import { viewIn } from '../../src/exercises/motion';
import { usePickStore } from '../../src/exercises/pickStore';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Backdrop } from '../../src/ui/Backdrop';
import { ChromeText } from '../../src/ui/ChromeText';
import { FilterChip } from '../../src/ui/FilterChip';
import { Glass } from '../../src/ui/Glass';
import { GlossButton } from '../../src/ui/GlossButton';
import { Mono } from '../../src/ui/Mono';
import { goBack } from '../../src/navigation/goBack';

const RECENT_LIMIT = 5;
const MAX_WIDTH = 440;

/** What the screen reads once per focus: tile counts, recent exercises, LAST summaries, settings. */
interface Library {
  counts: Record<string, number>;
  total: number;
  recent: Exercise[];
  last: Map<string, SetValues>;
  unit: Unit;
  haptics: boolean;
}

function loadLibrary(db: Db): Library {
  const counts = muscleCounts(db);
  const settings = getSettings(db);
  return {
    counts,
    total: Object.values(counts).reduce((a, b) => a + b, 0),
    recent: recentExercises(db, RECENT_LIMIT),
    last: lastTopSets(db),
    unit: settings.unit,
    haptics: settings.haptics,
  };
}

/** The list query for the current view, or null on the top level with an empty search. */
function queryFor(search: string, muscle: string | null, equipment: string | null): ExerciseQuery | null {
  if (muscle) return { search, muscle, equipment: equipment ?? undefined };
  return search.trim() ? { search } : null;
}

// Browse the library, or with mode=pick, pick exercises in order and return their ids to the
// caller via usePickStore (see src/exercises/pickStore.ts). Opens on muscle tiles; a tile opens
// that muscle in place; typing on the top level searches every muscle.
export default function ExerciseLibraryScreen() {
  const db = useDb();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { color, font, radius } = useTheme();
  const { mode, target } = useLocalSearchParams<{ mode?: string; target?: string }>();
  const picking = mode === 'pick';
  const setPick = usePickStore((s) => s.setPick);

  const [search, setSearch] = useState('');
  const [muscle, setMuscle] = useState<string | null>(null);
  const [equipment, setEquipment] = useState<string | null>(null);
  const [picked, setPicked] = useState<Exercise[]>([]);

  const query = useMemo(() => queryFor(search, muscle, equipment), [search, muscle, equipment]);
  const [library, setLibrary] = useState<Library>(() => loadLibrary(db));
  const [rows, setRows] = useState<Exercise[]>(() => (query ? listExercises(db, query) : []));
  // Re-read on focus so exercises created on the new-exercise screen appear, and on every filter change.
  useFocusEffect(
    useCallback(() => {
      setLibrary(loadLibrary(db));
    }, [db]),
  );
  useFocusEffect(
    useCallback(() => {
      setRows(query ? listExercises(db, query) : []);
    }, [db, query]),
  );
  const equipmentChips = useMemo(() => (muscle ? equipmentFor(db, muscle) : []), [db, muscle]);

  const openMuscle = useCallback((m: string) => {
    setSearch('');
    setEquipment(null);
    setMuscle(m);
  }, []);
  const closeMuscle = useCallback(() => {
    setSearch('');
    setEquipment(null);
    setMuscle(null);
  }, []);

  // Android hardware back closes an open muscle before it leaves the screen.
  useFocusEffect(
    useCallback(() => {
      if (!muscle) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        closeMuscle();
        return true;
      });
      return () => sub.remove();
    }, [muscle, closeMuscle]),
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
  const picksByMuscle = useMemo(() => {
    const out: Record<string, number> = {};
    for (const e of picked) out[e.muscle] = (out[e.muscle] ?? 0) + 1;
    return out;
  }, [picked]);
  const trayItems = useMemo(() => picked.map((e) => ({ id: e.id, name: e.name })), [picked]);

  const view: 'top' | 'search' | 'muscle' = muscle ? 'muscle' : search.trim() ? 'search' : 'top';
  const data = view === 'top' ? library.recent : rows;

  const lastFor = (ex: Exercise): string | null => {
    const top = library.last.get(ex.id);
    return top ? formatPrev(ex.type, library.unit, top) : null;
  };

  const renderRow = ({ item, index }: { item: Exercise; index: number }) => (
    <ExerciseRow
      exercise={item}
      picking={picking}
      position={positions.get(item.id) ?? null}
      last={lastFor(item)}
      index={index}
      onToggle={toggle}
    />
  );

  const sectionLabel = (text: string, testID?: string) => (
    <Mono testID={testID} style={[styles.section, { color: color.textDim }]}>
      {text}
    </Mono>
  );

  const tileRows: string[][] = [];
  for (let i = 0; i < MUSCLES.length; i += 2) tileRows.push(MUSCLES.slice(i, i + 2));

  const listHeader =
    view === 'top' ? (
      <View>
        <View style={styles.grid}>
          {tileRows.map((pair, r) => (
            <View key={pair.join('|')} style={styles.gridRow}>
              {pair.map((m, c) => (
                <MuscleTile
                  key={m}
                  muscle={m}
                  count={library.counts[m] ?? 0}
                  picks={picking ? (picksByMuscle[m] ?? 0) : 0}
                  index={r * 2 + c}
                  onPress={openMuscle}
                />
              ))}
              {pair.length === 1 ? <View style={styles.gridSpacer} /> : null}
            </View>
          ))}
        </View>
        {library.recent.length > 0 ? sectionLabel('RECENT', 'exercises-recent') : null}
      </View>
    ) : view === 'search' ? (
      sectionLabel(`RESULTS:[${rows.length}]`, 'exercises-results')
    ) : (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        <FilterChip label="Any" testID="equipment-chip-any" selected={equipment === null} onPress={() => setEquipment(null)} />
        {equipmentChips.map((e) => (
          <FilterChip
            key={e}
            label={e}
            testID={`equipment-chip-${e}`}
            selected={equipment === e}
            onPress={() => setEquipment(equipment === e ? null : e)}
          />
        ))}
      </ScrollView>
    );

  const empty =
    view === 'top' ? undefined : (
      <Text style={[styles.empty, { fontFamily: font.ui, color: color.textDim }]}>No match. Tap + NEW to create it.</Text>
    );

  const showBar = picking && picked.length > 0;

  return (
    <Backdrop>
      <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
        <View style={styles.header}>
          <GlossButton
            label={muscle ? '← Muscles' : '← Back'}
            variant="ghost"
            onPress={muscle ? closeMuscle : () => goBack()}
            testID="exercises-back"
          />
          <GlossButton
            label="+ New"
            variant="ghost"
            onPress={() => router.push('/exercises/new')}
            testID="exercises-new"
          />
        </View>

        <Animated.View key={muscle ?? 'top'} entering={muscle ? viewIn : FadeIn.duration(180)} style={styles.view}>
          <View style={styles.titleWrap}>
            <ChromeText size={40}>{muscle ?? (picking ? 'Pick exercises' : 'Exercises')}</ChromeText>
          </View>

          <Glass style={[styles.searchBox, { borderRadius: radius.md }]}>
            <SearchIcon color={color.textDim} />
            <TextInput
              testID="exercises-search"
              value={search}
              onChangeText={setSearch}
              placeholder={muscle ? `Search ${muscle}` : `Search ${library.total} exercises`}
              placeholderTextColor={color.textDim}
              autoCorrect={false}
              autoCapitalize="none"
              style={[styles.input, { fontFamily: font.ui, color: color.text }]}
            />
          </Glass>

          <FlatList
            style={styles.list}
            data={data}
            keyExtractor={(item) => item.id}
            renderItem={renderRow}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={listHeader}
            ListEmptyComponent={empty}
            contentContainerStyle={{ paddingBottom: (showBar ? PICK_BAR_SPACE : 24) + insets.bottom }}
          />
        </Animated.View>
      </View>

      {picking ? (
        <PickBar
          items={trayItems}
          onRemove={removePick}
          onMove={movePick}
          onAdd={confirmPick}
          haptics={library.haptics}
          bottomInset={insets.bottom}
        />
      ) : null}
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
  list: { flex: 1, marginTop: 4 },
  grid: { marginTop: 8, gap: 8 },
  gridRow: { flexDirection: 'row', gap: 8 },
  gridSpacer: { flex: 1 },
  section: { fontSize: 9.5, letterSpacing: 0.8, marginTop: 16, marginBottom: 8, marginHorizontal: 4 },
  chipRow: { paddingTop: 8, paddingBottom: 4 },
  empty: { textAlign: 'center', marginTop: 32, fontSize: 13 },
});
