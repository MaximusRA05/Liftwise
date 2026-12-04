import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { randomUUID } from 'expo-crypto';
import { getExercise, type Exercise } from '../../src/db/repos/exercises';
import { useDb } from '../../src/db/DbProvider';
import { deleteRoutine, getRoutine, saveRoutine, type RoutineExercise } from '../../src/db/repos/routines';
import { getSettings } from '../../src/db/repos/settings';
import { TYPE_CONFIG } from '../../src/domain/exerciseTypes';
import { fieldLabel } from '../../src/domain/setDisplay';
import { groupLabels, nextGroupLetter } from '../../src/domain/supersetGroups';
import { distanceFromM, distanceToM, fromKg, toKg } from '../../src/domain/units';
import type { SetType, Unit } from '../../src/domain/types';
import { usePickStore } from '../../src/exercises/pickStore';
import { useTheme } from '../../src/theme/ThemeProvider';
import { ActionMenu } from '../../src/ui/ActionMenu';
import { Backdrop } from '../../src/ui/Backdrop';
import { CheckBox } from '../../src/ui/CheckBox';
import { ChromeText } from '../../src/ui/ChromeText';
import { Glass } from '../../src/ui/Glass';
import { GlossButton } from '../../src/ui/GlossButton';
import { Mono } from '../../src/ui/Mono';
import { goBack } from '../../src/navigation/goBack';

const PICK_TARGET = 'routine-editor';

/** The fields a routine target can hold. RPE is for the live log only. */
type TargetField = 'kg' | 'reps' | 'durationSec' | 'distanceM';

/**
 * A target field. `stored` is the saved number (kg, m, s or a count) at full precision. `text` is set only
 * once the user edits the field, so an untouched value is saved exactly as it was loaded.
 */
interface FieldValue {
  stored: number | null;
  text: string | null;
}

interface DraftSet {
  setType: SetType;
  values: Record<TargetField, FieldValue>;
}

interface DraftExercise {
  key: string;
  exercise: Exercise;
  group: string | null;
  restSec: string;
  sets: DraftSet[];
}

/** Routine editor. `id` is a routine id, or `new` to create one. Exercises come from the picker (mode=pick). */
export default function RoutineEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const db = useDb();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { color, font } = useTheme();
  const takePick = usePickStore((s) => s.takePick);
  const unit: Unit = useMemo(() => getSettings(db).unit, [db]);

  const [routine] = useState(() => (isNew ? null : getRoutine(db, id)));
  const [name, setName] = useState(routine?.name ?? '');
  const [draft, setDraft] = useState<DraftExercise[]>(() => (routine ? routine.exercises.map(draftFromRoutine()) : []));
  const [selected, setSelected] = useState<string[]>([]);
  // Set while a save runs, so a double tap saves once.
  const savingRef = useRef(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Exercises chosen in the picker are appended when this screen regains focus.
  useFocusEffect(
    useCallback(() => {
      const ids = takePick(PICK_TARGET);
      if (!ids) return;
      const added = ids
        .map((exerciseId) => getExercise(db, exerciseId))
        .filter((e): e is Exercise => e !== null)
        .map(newDraftExercise);
      setDraft((prev) => [...prev, ...added]);
    }, [db, takePick]),
  );

  if (!isNew && !routine) {
    return (
      <Backdrop>
        <View style={[styles.empty, { paddingTop: insets.top + 24 }]}>
          <Text style={{ fontFamily: font.ui, color: color.textDim, marginBottom: 16 }}>Routine not found.</Text>
          <GlossButton label="Back" variant="ghost" onPress={() => goBack()} testID="routine-back" />
        </View>
      </Backdrop>
    );
  }

  const letters = groupLabels(draft.map((d) => ({ supersetGroup: d.group })));
  const canSave = name.trim().length > 0;
  const canSuperset = selected.length >= 2;

  const toggleSelected = (key: string) =>
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));

  const update = (key: string, patch: (d: DraftExercise) => DraftExercise) =>
    setDraft((prev) => prev.map((d) => (d.key === key ? patch(d) : d)));

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= draft.length) return;
    setDraft((prev) => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const remove = (key: string) => {
    setDraft((prev) => prev.filter((d) => d.key !== key));
    setSelected((prev) => prev.filter((k) => k !== key));
  };

  /** Puts every selected exercise into one new group. Other groups keep their letters. */
  const superset = () => {
    if (!canSuperset) return;
    const group = nextGroupLetter(draft.map((d) => d.group));
    setDraft((prev) => prev.map((d) => (selected.includes(d.key) ? { ...d, group } : d)));
    setSelected([]);
  };

  const save = () => {
    if (!canSave || savingRef.current) return;
    savingRef.current = true;
    try {
      saveRoutine(db, {
        id: routine?.id,
        name,
        exercises: draft.map((d, i) => toRoutineExercise(d, i, unit)),
      });
    } catch (e) {
      savingRef.current = false;
      throw e;
    }
    goBack();
  };

  const confirmDelete = () => {
    if (routine) setConfirmingDelete(true);
  };

  return (
    <Backdrop>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 40 }]}
      >
        <View style={styles.header}>
          <GlossButton label="Back" variant="ghost" onPress={() => goBack()} testID="routine-back" />
          <GlossButton label="Save" onPress={save} disabled={!canSave} testID="routine-save" />
        </View>

        <ChromeText size={36}>{name.trim() || (isNew ? 'NEW ROUTINE' : 'ROUTINE')}</ChromeText>

        <Glass style={styles.nameBox}>
          <TextInput
            testID="routine-name"
            accessibilityLabel="Routine name"
            value={name}
            onChangeText={setName}
            placeholder="Routine name"
            placeholderTextColor={color.textDim}
            style={[styles.nameInput, { fontFamily: font.ui, color: color.text }]}
          />
        </Glass>

        {draft.map((d, index) => (
          <ExerciseCard
            key={d.key}
            draft={d}
            index={index}
            count={draft.length}
            unit={unit}
            letter={d.group ? (letters.get(d.group) ?? null) : null}
            selected={selected.includes(d.key)}
            onToggleSelected={() => toggleSelected(d.key)}
            onUpdate={(patch) => update(d.key, patch)}
            onMove={(delta) => move(index, delta)}
            onRemove={() => remove(d.key)}
          />
        ))}

        <View style={styles.footer}>
          <GlossButton
            label="+ Add exercise"
            variant="ghost"
            onPress={() => router.push(`/exercises?mode=pick&target=${PICK_TARGET}`)}
            testID="routine-add-exercise"
          />
          <GlossButton
            label={canSuperset ? `Superset ${selected.length}` : 'Superset'}
            onPress={superset}
            disabled={!canSuperset}
            testID="routine-superset"
          />
        </View>

        {routine ? (
          <View style={styles.footer}>
            <GlossButton label="Delete routine" variant="ghost" onPress={confirmDelete} testID="routine-delete" />
          </View>
        ) : null}
      </ScrollView>

      <ActionMenu
        visible={confirmingDelete}
        title="DELETE ROUTINE?"
        message="The routine is removed from Train. Workouts started from it keep their sets."
        cancelLabel="Keep"
        onClose={() => setConfirmingDelete(false)}
        testID="routine-delete-confirm"
        actions={[
          {
            label: 'Delete',
            destructive: true,
            onPress: () => {
              if (!routine) return;
              deleteRoutine(db, routine.id);
              goBack();
            },
          },
        ]}
      />
    </Backdrop>
  );
}

function ExerciseCard({
  draft,
  index,
  count,
  unit,
  letter,
  selected,
  onToggleSelected,
  onUpdate,
  onMove,
  onRemove,
}: {
  draft: DraftExercise;
  index: number;
  count: number;
  unit: Unit;
  letter: string | null;
  selected: boolean;
  onToggleSelected(): void;
  onUpdate(patch: (d: DraftExercise) => DraftExercise): void;
  onMove(delta: number): void;
  onRemove(): void;
}) {
  const { color, font } = useTheme();
  const type = draft.exercise.type;
  const fields = targetFields(type);

  const setRest = (restSec: string) => onUpdate((d) => ({ ...d, restSec }));
  const setValue = (setIndex: number, field: TargetField, text: string) =>
    onUpdate((d) => ({
      ...d,
      sets: d.sets.map((s, i) =>
        i === setIndex ? { ...s, values: { ...s.values, [field]: { stored: s.values[field].stored, text } } } : s,
      ),
    }));
  const addSet = () => onUpdate((d) => ({ ...d, sets: [...d.sets, emptySet()] }));
  const removeSet = (setIndex: number) => onUpdate((d) => ({ ...d, sets: d.sets.filter((_, i) => i !== setIndex) }));
  const unlink = () => onUpdate((d) => ({ ...d, group: null }));

  return (
    <Glass style={styles.card} testID={`routine-exercise-${draft.key}`}>
      <View style={styles.cardHeader}>
        <CheckBox checked={selected} onPress={onToggleSelected} testID={`select-${draft.key}`} />
        <Text style={[styles.exerciseName, { fontFamily: font.display, color: color.text }]} numberOfLines={1}>
          {draft.exercise.name}
        </Text>
        <ArrowButton label="Move up" glyph="↑" disabled={index === 0} onPress={() => onMove(-1)} testID={`move-up-${draft.key}`} />
        <ArrowButton label="Move down" glyph="↓" disabled={index === count - 1} onPress={() => onMove(1)} testID={`move-down-${draft.key}`} />
      </View>

      {letter ? (
        <View style={styles.groupRow}>
          <Mono style={{ fontSize: 10, color: color.accent }}>{`SUPERSET:[${letter}]`}</Mono>
          <GlossButton label="Unlink" variant="ghost" onPress={unlink} testID={`unlink-${draft.key}`} />
        </View>
      ) : null}

      <View style={styles.restRow}>
        <Mono style={{ fontSize: 10, color: color.textDim }}>REST (S)</Mono>
        <NumberField
          label={`Rest for ${draft.exercise.name}`}
          value={draft.restSec}
          onChangeText={setRest}
          placeholder="default"
          testID={`rest-${draft.key}`}
          width={96}
        />
      </View>

      <View style={styles.targetHeader}>
        <Mono style={[styles.setNum, { fontSize: 10, color: color.textDim }]}>SET</Mono>
        {fields.map((field) => (
          <Mono key={field} style={[styles.cell, { fontSize: 10, color: color.textDim }]}>
            {headerFor(type, field, unit)}
          </Mono>
        ))}
        <View style={styles.removeSlot} />
      </View>

      {draft.sets.map((set, setIndex) => (
        <View key={setIndex} style={styles.targetRow} testID={`target-row-${draft.key}-${setIndex}`}>
          <Mono style={[styles.setNum, { fontSize: 12, color: color.text }]}>
            {set.setType === 'normal' ? String(setIndex + 1) : set.setType.toUpperCase()}
          </Mono>
          {fields.map((field) => (
            <View key={field} style={styles.cell}>
              <NumberField
                label={`${headerFor(type, field, unit)} for set ${setIndex + 1} of ${draft.exercise.name}`}
                value={shownText(field, set.values[field], unit)}
                onChangeText={(text) => setValue(setIndex, field, text)}
                placeholder="—"
                testID={`target-${draft.key}-${setIndex}-${field}`}
              />
            </View>
          ))}
          <ArrowButton label="Remove set" glyph="×" disabled={false} onPress={() => removeSet(setIndex)} testID={`remove-set-${draft.key}-${setIndex}`} />
        </View>
      ))}

      <View style={styles.cardFooter}>
        <GlossButton label="+ Add set" variant="ghost" onPress={addSet} testID={`add-set-${draft.key}`} />
        <GlossButton label="Remove" variant="ghost" onPress={onRemove} testID={`remove-exercise-${draft.key}`} />
      </View>
    </Glass>
  );
}

/** A numeric field. The focused field gets the theme's accent border. */
function NumberField({
  label,
  value,
  onChangeText,
  placeholder,
  testID,
  width,
}: {
  label: string;
  value: string;
  onChangeText(text: string): void;
  placeholder: string;
  testID: string;
  width?: number;
}) {
  const { color, font, radius } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      testID={testID}
      accessibilityLabel={label}
      value={value}
      onChangeText={onChangeText}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      keyboardType="decimal-pad"
      placeholder={placeholder}
      placeholderTextColor={color.textDim}
      style={[
        styles.input,
        {
          width,
          fontFamily: font.mono,
          color: color.text,
          borderRadius: radius.sm,
          borderWidth: 1,
          borderColor: focused ? color.accent : color.glassBorder,
        },
      ]}
    />
  );
}

/** A small accessible arrow or remove control. */
function ArrowButton({
  label,
  glyph,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  glyph: string;
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { color, font, radius } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={[
        styles.arrow,
        { borderRadius: radius.pill, borderWidth: 1, borderColor: color.glassBorder, opacity: disabled ? 0.35 : 1 },
      ]}
    >
      <Text style={{ fontFamily: font.uiBold, fontSize: 14, color: color.text }}>{glyph}</Text>
    </Pressable>
  );
}

// ---- drafts and units -------------------------------------------------------------------------

/** Target fields for an exercise type, without RPE. */
function targetFields(type: Exercise['type']): TargetField[] {
  return TYPE_CONFIG[type].fields.filter((f): f is TargetField => f !== 'rpe');
}

const EMPTY_FIELD: FieldValue = { stored: null, text: null };

function emptySet(setType: SetType = 'normal'): DraftSet {
  return { setType, values: { kg: EMPTY_FIELD, reps: EMPTY_FIELD, durationSec: EMPTY_FIELD, distanceM: EMPTY_FIELD } };
}

function newDraftExercise(exercise: Exercise): DraftExercise {
  return { key: randomUUID(), exercise, group: null, restSec: '', sets: [] };
}

function draftFromRoutine(): (re: RoutineExercise) => DraftExercise {
  return (re) => ({
    key: re.id,
    exercise: re.exercise,
    group: re.supersetGroup,
    restSec: re.restSec == null ? '' : String(re.restSec),
    sets: re.targets.map((t) => ({
      setType: t.setType,
      values: {
        kg: { stored: t.kg, text: null },
        reps: { stored: t.reps, text: null },
        durationSec: { stored: t.durationSec, text: null },
        distanceM: { stored: t.distanceM, text: null },
      },
    })),
  });
}

/** The text shown for a field: what the user typed, else the stored value in the user's unit. */
function shownText(field: TargetField, v: FieldValue, unit: Unit): string {
  return v.text ?? showValue(field, v.stored, unit);
}

/** Stored value to the text shown in the field, in the user's unit. Display only: never saved back. */
function showValue(field: TargetField, stored: number | null, unit: Unit): string {
  if (stored == null) return '';
  const shown = field === 'kg' ? fromKg(stored, unit) : field === 'distanceM' ? distanceFromM(stored, unit) : stored;
  return String(Math.round(shown * 100) / 100);
}

/** Text from a field to the stored value (kg, m, s or a count). Empty or non-numeric gives null. */
function storeValue(field: TargetField, text: string, unit: Unit): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return null;
  if (field === 'kg') return toKg(n, unit);
  if (field === 'distanceM') return distanceToM(n, unit);
  return Math.round(n);
}

function toRoutineExercise(d: DraftExercise, position: number, unit: Unit): RoutineExercise {
  const rest = d.restSec.trim() === '' ? null : Math.round(Number(d.restSec));
  return {
    id: d.key,
    exercise: d.exercise,
    position,
    supersetGroup: d.group,
    restSec: rest == null || !Number.isFinite(rest) ? null : rest,
    targets: d.sets.map((s) => {
      const fields = targetFieldsValues(s.values, unit);
      return { setType: s.setType, ...fields, rpe: null };
    }),
  };
}

/** A field's value to save: the untouched stored number, or the typed text converted to storage units. */
function resolveValue(field: TargetField, v: FieldValue, unit: Unit): number | null {
  return v.text === null ? v.stored : storeValue(field, v.text, unit);
}

function targetFieldsValues(values: Record<TargetField, FieldValue>, unit: Unit) {
  return {
    kg: resolveValue('kg', values.kg, unit),
    reps: resolveValue('reps', values.reps, unit),
    durationSec: resolveValue('durationSec', values.durationSec, unit),
    distanceM: resolveValue('distanceM', values.distanceM, unit),
  };
}

/** Column header. The weight label follows the unit; distance and time show their unit. */
function headerFor(type: Exercise['type'], field: TargetField, unit: Unit): string {
  const base = fieldLabel(type, field);
  if (field === 'kg') return base.replace('KG', unit === 'lb' ? 'LB' : 'KG');
  if (field === 'distanceM') return `${base} ${unit === 'lb' ? 'MI' : 'KM'}`;
  if (field === 'durationSec') return `${base} S`;
  return base;
}

const styles = StyleSheet.create({
  empty: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  content: {
    paddingHorizontal: 16,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  nameBox: {
    paddingHorizontal: 14,
  },
  nameInput: {
    fontSize: 18,
    paddingVertical: 12,
  },
  card: {
    padding: 14,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  exerciseName: {
    flex: 1,
    fontSize: 20,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  restRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  targetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  setNum: {
    width: 44,
  },
  cell: {
    flex: 1,
  },
  removeSlot: {
    width: 36,
  },
  input: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 14,
    minWidth: 56,
    flex: 1,
  },
  arrow: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
