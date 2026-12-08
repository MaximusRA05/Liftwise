import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { sheetShouldClose } from '../domain/sheetDrag';
import { dialScale } from '../domain/dialScale';
import { TYPE_CONFIG } from '../domain/exerciseTypes';
import { deltaLabel } from '../domain/plates';
import { fieldLabel } from '../domain/setDisplay';
import type { ExerciseType, SetField, SetValues, Unit } from '../domain/types';
import { toDisplay, toStorage } from '../domain/fieldUnits';
import { formatDuration } from '../domain/units';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from '../ui/Glass';
import { Mono } from '../ui/Mono';
import { Dial } from './Dial';
import { PlateBar } from './PlateBar';
import { SetTicket, type TicketCell } from './SetTicket';

export interface DialSheetProps {
  visible: boolean;
  exerciseType: ExerciseType;
  exerciseName: string;
  /** Exercise equipment (`barbell`, `dumbbell`, ...). Plates show only for barbells. */
  equipment?: string;
  /** 1-based number of the set being edited. */
  setNumber: number;
  unit: Unit;
  /** The field being edited. The parent owns it and changes it through onSelectField. */
  initialField: SetField;
  /** The set being edited, in storage units (kg, seconds, meters). */
  set: SetValues;
  /** The same set from last session, or null. */
  prev: SetValues | null;
  plateStepKg?: number;
  /** "Same as last" values in storage units (see sameAsLastPatch). Empty or missing dims the chip. */
  samePatch?: Partial<SetValues>;
  haptics?: boolean;
  /** Receives a patch in storage units. */
  onChange(patch: Partial<SetValues>): void;
  /** A ticket cell was tapped. The parent moves `initialField` there. */
  onSelectField(field: SetField): void;
  onClose(): void;
}

/** Bottom sheet: a set ticket (one cell per field), the dial for the active field, plates, and a slide to log. */
export function DialSheet({
  visible,
  exerciseType,
  exerciseName,
  equipment,
  setNumber,
  unit,
  initialField,
  set,
  prev,
  plateStepKg,
  samePatch,
  haptics = true,
  onChange,
  onSelectField,
  onClose,
}: DialSheetProps) {
  const { color } = useTheme();
  const field = initialField;
  const tabs = TYPE_CONFIG[exerciseType].dialTabs;
  const scale = useMemo(() => dialScale(field, unit, plateStepKg), [field, unit, plateStepKg]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const displayValue = toDisplay(field, set[field] ?? 0, unit);
  const delta = deltaLabel(deltaOf(field, set, prev, unit));

  const cells: TicketCell[] = tabs.map((tab) => ({
    field: tab,
    label: fieldLabel(exerciseType, tab),
    text: formatterFor(tab)(toDisplay(tab, set[tab] ?? 0, unit)),
  }));

  const lastRaw = prev?.[field];
  const lastValue = lastRaw == null ? undefined : toDisplay(field, lastRaw, unit);
  const canCopy = samePatch !== undefined && Object.keys(samePatch).length > 0;

  const handleDialChange = (display: number) => {
    onChange({ [field]: toStorage(field, display, unit) } as Partial<SetValues>);
  };

  const select = (next: SetField) => {
    setEditing(false);
    onSelectField(next);
  };

  const startEdit = () => {
    setDraft(formatterFor(field)(displayValue));
    setEditing(true);
  };

  // Submit and blur can both fire for one edit, so only the first one commits.
  const commit = () => {
    if (!editing) return;
    setEditing(false);
    const parsed = (field === 'durationSec' ? parseDuration : parseNumber)(draft);
    if (parsed === null) return;
    handleDialChange(Math.min(scale.max, Math.max(scale.min, parsed)));
  };

  // Drag the handle or header down: the sheet follows the finger and the backdrop fades.
  const dragY = useSharedValue(0);
  const panelH = useSharedValue(600);
  useEffect(() => {
    if (visible) dragY.set(0);
  }, [visible, dragY]);
  const dragToClose = useMemo(() => makeDragToClose(dragY, panelH, onClose), [dragY, panelH, onClose]);
  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.value }] }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(1, dragY.value / Math.max(1, panelH.value)),
  }));

  const showPlates = field === 'kg' && exerciseType === 'weight_reps' && equipment === 'barbell';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close dial"
            onPress={onClose}
            style={[StyleSheet.absoluteFill, { backgroundColor: color.bg, opacity: 0.6 }]}
          />
        </Animated.View>
        <Animated.View style={panelStyle} onLayout={(e) => panelH.set(e.nativeEvent.layout.height)}>
        <Glass style={[styles.panel, { backgroundColor: color.sheet }]}>
          <GestureDetector gesture={dragToClose}>
            <View collapsable={false}>
          <View style={[styles.handle, { backgroundColor: color.glassBorder }]} />

          <View style={styles.header}>
            <Mono numberOfLines={1} style={[styles.headerLeft, { fontSize: 11, color: color.textDim }]}>
              {`SET ${setNumber} · ${exerciseName.toUpperCase()}`}
            </Mono>
            {delta !== null ? <Mono style={{ fontSize: 11, color: color.textDim }}>{delta}</Mono> : null}
            <Pressable
              testID="same-as-last"
              accessibilityRole="button"
              accessibilityLabel="Same as last"
              accessibilityState={{ disabled: !canCopy }}
              disabled={!canCopy}
              onPress={() => samePatch && onChange(samePatch)}
              style={({ pressed }) => [
                styles.chip,
                { borderColor: color.glassBorder, opacity: canCopy ? (pressed ? 0.6 : 1) : 0.35 },
              ]}
            >
              <Mono style={{ fontSize: 10, color: color.text }}>SAME AS LAST</Mono>
            </Pressable>
          </View>
            </View>
          </GestureDetector>

          <SetTicket
            cells={cells}
            active={field}
            onSelect={select}
            editing={editing}
            draft={draft}
            onDraftChange={setDraft}
            onEditStart={startEdit}
            onEditCommit={commit}
          />

          <Dial testID="dial" value={displayValue} scale={scale} onChange={handleDialChange} haptics={haptics} format={formatterFor(field)} lastValue={lastValue} />

          {showPlates ? <PlateBar total={displayValue} unit={unit} /> : null}

        </Glass>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** Trims to two decimals so `82.5` shows as `82.5` and `80` as `80`. */
function trimNumber(v: number): string {
  return String(Math.round(v * 100) / 100);
}

function formatterFor(field: SetField): (v: number) => string {
  return field === 'durationSec' ? formatDuration : trimNumber;
}

function parseNumber(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() === '' || !Number.isFinite(n) ? null : n;
}

/** Accepts `m:ss` or plain seconds. */
function parseDuration(text: string): number | null {
  const t = text.trim();
  const mmss = /^(\d+):(\d{1,2})$/.exec(t);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const n = Number(t);
  return t === '' || !Number.isFinite(n) ? null : n;
}

/** Difference from last session on the active field, in display units. Null when either side is missing. */
function deltaOf(field: SetField, set: SetValues, prev: SetValues | null, unit: Unit): number | null {
  const current = set[field];
  const before = prev?.[field];
  if (current == null || before == null) return null;
  return toDisplay(field, current, unit) - toDisplay(field, before, unit);
}

/**
 * Pan on the sheet's top strip. Past the close threshold (or flicked down) the sheet slides away and
 * closes; otherwise it springs back. Runs on the UI thread; everything it calls is a worklet.
 */
function makeDragToClose(dragY: SharedValue<number>, panelH: SharedValue<number>, onClose: () => void) {
  return Gesture.Pan()
    .activeOffsetY([-4, 4])
    .onUpdate((e) => {
      'worklet';
      dragY.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      'worklet';
      if (sheetShouldClose(dragY.value, e.velocityY, panelH.value)) {
        dragY.value = withTiming(panelH.value, { duration: 180 }, (done) => {
          'worklet';
          if (done) scheduleOnRN(onClose);
        });
      } else {
        dragY.value = withSpring(0, { damping: 18, stiffness: 220 });
      }
    });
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 8,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  headerLeft: {
    flexShrink: 1,
  },
});
