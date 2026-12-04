import React, { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { dialScale } from '../domain/dialScale';
import { TYPE_CONFIG } from '../domain/exerciseTypes';
import { fieldLabel, formatPrev } from '../domain/setDisplay';
import type { ExerciseType, SetField, SetValues, Unit } from '../domain/types';
import { distanceFromM, distanceToM, formatDuration, fromKg, toKg } from '../domain/units';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from '../ui/Glass';
import { GlossButton } from '../ui/GlossButton';
import { Mono } from '../ui/Mono';
import { Dial } from './Dial';

export interface DialSheetProps {
  visible: boolean;
  exerciseType: ExerciseType;
  unit: Unit;
  /** The field being edited. The parent owns it: the next button calls onNext and the parent passes the new field back. */
  initialField: SetField;
  /** The set being edited, in storage units (kg, seconds, meters). */
  set: SetValues;
  /** The same set from last session, or null. */
  prev: SetValues | null;
  plateStepKg?: number;
  haptics?: boolean;
  /** Receives a patch in storage units. */
  onChange(patch: Partial<SetValues>): void;
  /** The next button on a non-final tab. The parent moves `initialField` to the next tab. */
  onNext(): void;
  onLog(): void;
  onClose(): void;
}

/** Bottom sheet holding the dial for one set field, with tabs, a meta row and the two actions. */
export function DialSheet({
  visible,
  exerciseType,
  unit,
  initialField,
  set,
  prev,
  plateStepKg,
  haptics = true,
  onChange,
  onNext,
  onLog,
  onClose,
}: DialSheetProps) {
  const { color } = useTheme();
  const field = initialField;
  const tabs = TYPE_CONFIG[exerciseType].dialTabs;
  const nextField = nextDialTab(exerciseType, field);
  const scale = useMemo(() => dialScale(field, unit, plateStepKg), [field, unit, plateStepKg]);

  const displayValue = toDisplay(field, set[field] ?? 0, unit);
  const delta = deltaText(field, set, prev, unit);

  const handleDialChange = (display: number) => {
    onChange({ [field]: toStorage(field, display, unit) } as Partial<SetValues>);
  };

  const advance = () => {
    if (nextField === null) {
      onClose();
      return;
    }
    onNext();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.root}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close dial"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: color.bg, opacity: 0.6 }]}
        />
        <Glass style={[styles.panel, { backgroundColor: color.sheet }]}>
          <View style={[styles.handle, { backgroundColor: color.glassBorder }]} />

          <View style={styles.tabs}>
            {tabs.map((tab) => {
              const label = fieldLabel(exerciseType, tab);
              return (
                <Mono key={tab} testID={`sheet-tab-${tab}`} style={{ fontSize: 11, color: color.text, opacity: tab === field ? 1 : 0.35 }}>
                  {tab === field ? `[${label}]` : label}
                </Mono>
              );
            })}
          </View>

          <View style={styles.meta}>
            <Mono style={metaStyle(color.textDim)}>{`PREV:[${formatPrev(exerciseType, unit, prev)}]`}</Mono>
            <Mono style={metaStyle(color.textDim)}>{`STEP:[${scale.step}]`}</Mono>
            {delta !== null ? <Mono style={metaStyle(color.accent)}>{delta}</Mono> : null}
          </View>

          <Dial
            testID="dial"
            value={displayValue}
            scale={scale}
            onChange={handleDialChange}
            haptics={haptics}
            format={formatterFor(field)}
            parse={field === 'durationSec' ? parseDuration : undefined}
          />

          <View style={styles.actions}>
            <GlossButton
              label={nextField === null ? 'DONE' : `${fieldLabel(exerciseType, nextField)} →`}
              variant="ghost"
              onPress={advance}
              testID="sheet-next"
            />
            <GlossButton label="LOG SET" onPress={onLog} testID="sheet-log" />
          </View>
        </Glass>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** The tab after `field` for this exercise type, or null on the last tab. */
export function nextDialTab(exerciseType: ExerciseType, field: SetField): SetField | null {
  const tabs = TYPE_CONFIG[exerciseType].dialTabs;
  const index = tabs.indexOf(field);
  return index >= 0 ? (tabs[index + 1] ?? null) : null;
}

function metaStyle(colour: string) {
  return { fontSize: 11, color: colour };
}

/** Stored value to the dial's display units. */
function toDisplay(field: SetField, stored: number, unit: Unit): number {
  switch (field) {
    case 'kg':
      return fromKg(stored, unit);
    case 'distanceM':
      return distanceFromM(stored, unit);
    default:
      return stored;
  }
}

/** Dial display value to the stored units that updateSet expects. */
function toStorage(field: SetField, display: number, unit: Unit): number {
  switch (field) {
    case 'kg':
      return toKg(display, unit);
    case 'distanceM':
      return distanceToM(display, unit);
    default:
      return display;
  }
}

/** Trims to two decimals so `82.5` shows as `82.5` and `80` as `80`. */
function trimNumber(v: number): string {
  return String(Math.round(v * 100) / 100);
}

function formatterFor(field: SetField): (v: number) => string {
  return field === 'durationSec' ? formatDuration : trimNumber;
}

/** Accepts `m:ss` or plain seconds. */
function parseDuration(text: string): number | null {
  const t = text.trim();
  const mmss = /^(\d+):(\d{1,2})$/.exec(t);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const n = Number(t);
  return t === '' || !Number.isFinite(n) ? null : n;
}

/** Difference from last session on the active field, in display units, with a sign. Null when either side is missing. */
function deltaText(field: SetField, set: SetValues, prev: SetValues | null, unit: Unit): string | null {
  const current = set[field];
  const before = prev?.[field];
  if (current == null || before == null) return null;
  const d = toDisplay(field, current, unit) - toDisplay(field, before, unit);
  const text = trimNumber(d);
  return d > 0 ? `+${text}` : text;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  panel: {
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 24,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 4,
    alignSelf: 'center',
    marginBottom: 12,
  },
  tabs: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 18,
    marginBottom: 6,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 4,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
});
