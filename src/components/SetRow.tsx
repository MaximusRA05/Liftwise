import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { WSet } from '../db/repos/workouts';
import { TYPE_CONFIG } from '../domain/exerciseTypes';
import { fieldLabel, formatFieldValue, formatPrev } from '../domain/setDisplay';
import type { ExerciseType, SetField, SetValues, Unit } from '../domain/types';
import { useTheme } from '../theme/ThemeProvider';
import { CheckBox } from '../ui/CheckBox';

export interface SetRowProps {
  set: WSet;
  exerciseType: ExerciseType;
  unit: Unit;
  prev: SetValues | null;
  /** The field waiting for an edit (the dial opens on it in Task 11). Outlined in the signal colour. */
  editingField?: SetField | null;
  /** Each handler is optional. A missing one makes that control read-only: no press, no checkbox, no long-press. */
  onPressField?(field: SetField): void;
  onToggle?(): void;
  onLongPress?(): void;
}

const SET_TYPE_LETTER = { warmup: 'W', drop: 'D', failure: 'F' } as const;

/** One set. Columns follow TYPE_CONFIG for the exercise type. */
export function SetRow({
  set,
  exerciseType,
  unit,
  prev,
  editingField = null,
  onPressField,
  onToggle,
  onLongPress,
}: SetRowProps) {
  const { color, font, radius } = useTheme();
  const fields = TYPE_CONFIG[exerciseType].fields;
  const numberLabel = set.setType === 'normal' ? String(set.position + 1) : SET_TYPE_LETTER[set.setType];

  return (
    <Pressable testID={`set-row-${set.id}`} onLongPress={onLongPress} delayLongPress={350} style={styles.row}>
      <Text
        style={[
          styles.num,
          { fontFamily: font.mono, color: set.setType === 'normal' ? color.textDim : color.text },
        ]}
      >
        {numberLabel}
      </Text>
      <Text style={[styles.prev, { fontFamily: font.mono, color: color.textDim }]} numberOfLines={1}>
        {formatPrev(exerciseType, unit, prev)}
      </Text>
      {fields.map((field) => {
        const editing = editingField === field;
        return (
          <Pressable
            key={field}
            testID={`${set.id}-${field}`}
            accessibilityLabel={fieldLabel(exerciseType, field)}
            onPress={onPressField ? () => onPressField(field) : undefined}
            disabled={!onPressField}
            style={[
              styles.cell,
              {
                borderRadius: radius.sm,
                borderWidth: editing ? 1.5 : 0,
                borderColor: color.signal,
              },
            ]}
          >
            <Text style={{ fontFamily: font.mono, color: color.text }} numberOfLines={1}>
              {formatFieldValue(field, set[field], unit)}
            </Text>
          </Pressable>
        );
      })}
      <View style={styles.check}>
        {set.prs.length > 0 ? <PrBadge /> : null}
        {onToggle ? <CheckBox checked={set.completed} onPress={onToggle} testID={`set-toggle-${set.id}`} /> : null}
      </View>
    </Pressable>
  );
}

function PrBadge() {
  const { color, font, radius } = useTheme();
  return (
    <View style={[styles.pr, { borderColor: color.accent, borderRadius: radius.sm }]}>
      <Text style={{ fontFamily: font.mono, fontSize: 9, color: color.accent }}>PR</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingVertical: 4,
  },
  num: {
    width: 28,
    fontSize: 13,
    textAlign: 'center',
  },
  prev: {
    width: 84,
    fontSize: 11,
    paddingHorizontal: 4,
  },
  cell: {
    flex: 1,
    paddingVertical: 6,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  check: {
    width: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  pr: {
    borderWidth: 1,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
});
