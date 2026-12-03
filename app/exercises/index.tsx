import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDb } from '../../src/db/DbProvider';
import { EQUIPMENT, MUSCLES, listExercises, type Exercise } from '../../src/db/repos/exercises';
import { usePickStore } from '../../src/exercises/pickStore';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Backdrop } from '../../src/ui/Backdrop';
import { CheckBox } from '../../src/ui/CheckBox';
import { ChromeText } from '../../src/ui/ChromeText';
import { FilterChip } from '../../src/ui/FilterChip';
import { Glass } from '../../src/ui/Glass';
import { GlossButton } from '../../src/ui/GlossButton';
import { Mono } from '../../src/ui/Mono';

// Browse the library, or with mode=pick, multi-select exercises and return their ids
// to the caller via usePickStore (see src/exercises/pickStore.ts).
export default function ExerciseLibraryScreen() {
  const db = useDb();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { color, font } = useTheme();
  const { mode, target } = useLocalSearchParams<{ mode?: string; target?: string }>();
  const picking = mode === 'pick';
  const setPick = usePickStore((s) => s.setPick);

  const [search, setSearch] = useState('');
  const [muscle, setMuscle] = useState<string | null>(null);
  const [equipment, setEquipment] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const query = useMemo(
    () => ({ search, muscle: muscle ?? undefined, equipment: equipment ?? undefined }),
    [search, muscle, equipment],
  );
  const [rows, setRows] = useState<Exercise[]>(() => listExercises(db, query));
  // Re-query on focus so exercises created on the new-exercise screen appear, and on every filter change.
  useFocusEffect(
    useCallback(() => {
      setRows(listExercises(db, query));
    }, [db, query]),
  );

  const toggle = (id: string) =>
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const confirmPick = () => {
    if (picked.length === 0) return;
    setPick(target ?? '', picked);
    router.back();
  };

  const renderRow = ({ item }: { item: Exercise }) => {
    const selected = picked.includes(item.id);
    return (
      <Pressable
        testID={`exercise-row-${item.id}`}
        accessibilityRole="button"
        accessibilityLabel={item.name}
        disabled={!picking}
        onPress={() => toggle(item.id)}
        style={[styles.row, { borderBottomColor: color.glassBorder }]}
      >
        {picking ? <CheckBox checked={selected} onPress={() => toggle(item.id)} /> : null}
        <Text style={[styles.name, { fontFamily: font.ui, color: color.text }]} numberOfLines={1}>
          {item.name}
        </Text>
        <Mono style={{ fontSize: 11, color: color.textDim }}>{item.muscle.toUpperCase()}</Mono>
      </Pressable>
    );
  };

  return (
    <Backdrop>
      <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
        <View style={styles.header}>
          <GlossButton label="Back" variant="ghost" onPress={() => router.back()} testID="exercises-back" />
          {picking ? null : (
            <GlossButton
              label="New exercise"
              onPress={() => router.push('/exercises/new')}
              testID="exercises-new"
            />
          )}
        </View>
        <View style={styles.titleWrap}>
          <ChromeText size={40}>{picking ? 'Pick exercises' : 'Exercises'}</ChromeText>
        </View>

        <Glass style={styles.searchBox}>
          <TextInput
            testID="exercises-search"
            value={search}
            onChangeText={setSearch}
            placeholder="Search exercises"
            placeholderTextColor={color.textDim}
            autoCorrect={false}
            autoCapitalize="none"
            style={[styles.input, { fontFamily: font.ui, color: color.text }]}
          />
        </Glass>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <FilterChip label="All muscles" selected={muscle === null} onPress={() => setMuscle(null)} />
          {MUSCLES.map((m) => (
            <FilterChip
              key={m}
              label={m}
              testID={`muscle-chip-${m}`}
              selected={muscle === m}
              onPress={() => setMuscle(muscle === m ? null : m)}
            />
          ))}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <FilterChip label="Any equipment" selected={equipment === null} onPress={() => setEquipment(null)} />
          {EQUIPMENT.map((e) => (
            <FilterChip
              key={e}
              label={e}
              testID={`equipment-chip-${e}`}
              selected={equipment === e}
              onPress={() => setEquipment(equipment === e ? null : e)}
            />
          ))}
        </ScrollView>

        <FlatList
          style={styles.list}
          data={rows}
          keyExtractor={(item) => item.id}
          renderItem={renderRow}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <Text style={[styles.empty, { fontFamily: font.ui, color: color.textDim }]}>No exercises match.</Text>
          }
          contentContainerStyle={{ paddingBottom: picking ? 96 : insets.bottom + 24 }}
        />

        {picking ? (
          <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
            <GlossButton
              label={`Add ${picked.length}`}
              onPress={confirmPick}
              disabled={picked.length === 0}
              testID="exercises-confirm"
            />
          </View>
        ) : null}
      </View>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleWrap: { marginTop: 8 },
  searchBox: { marginTop: 12 },
  input: { paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
  chipRow: { paddingVertical: 6 },
  list: { flex: 1, marginTop: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  name: { flex: 1, fontSize: 16 },
  empty: { textAlign: 'center', marginTop: 32, fontSize: 14 },
  footer: { paddingTop: 12 },
});
