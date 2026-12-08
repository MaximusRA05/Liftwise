import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import type { SetField } from '../domain/types';
import { useTheme } from '../theme/ThemeProvider';
import { LIQUID_EASE, LIQUID_MS } from '../ui/liquid';
import { Mono } from '../ui/Mono';
import { RollingDigits } from '../ui/RollingDigits';

const VALUE_H = 56;
/** Widest value the ticket sizes for up front, e.g. 102.5 kg. */
const SIZE_TEMPLATE = '000.0';
const CELL_PAD_X = 14;
const UNDERLINE_H = 2;

export interface TicketCell {
  field: SetField;
  label: string;
  /** Formatted value in display units. */
  text: string;
}

export interface SetTicketProps {
  cells: TicketCell[];
  active: SetField;
  onSelect(field: SetField): void;
  /** True while the keyboard fallback is open on the active cell. */
  editing: boolean;
  draft: string;
  onDraftChange(text: string): void;
  onEditStart(): void;
  onEditCommit(): void;
}

/** Largest value size (up to VALUE_H) whose digits fit the cell, using RollingDigits' column widths. */
function fitSize(text: string, cellW: number): number {
  if (cellW <= 0) return VALUE_H;
  let units = 0;
  for (const ch of text) units += ch === '.' || ch === ',' ? 0.28 : 0.5;
  return Math.max(28, Math.min(VALUE_H, Math.floor((cellW - CELL_PAD_X * 2) / Math.max(units, 0.5))));
}

// Module-level so the React Compiler lint sees no shared-value writes inside the component.
function slideTo(x: SharedValue<number>, to: number): void {
  x.value = withTiming(to, { duration: LIQUID_MS, easing: LIQUID_EASE });
}

/** The set as one ticket: a cell per field. The signal underline slides to the active cell. */
export function SetTicket({ cells, active, onSelect, editing, draft, onDraftChange, onEditStart, onEditCommit }: SetTicketProps) {
  const { color, font, radius } = useTheme();
  const [cellW, setCellW] = useState(0);
  const x = useSharedValue(0);
  const activeIndex = Math.max(0, cells.findIndex((c) => c.field === active));

  useEffect(() => {
    if (cellW > 0) slideTo(x, activeIndex * cellW);
  }, [x, activeIndex, cellW]);

  const underline = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  const onLayout = (e: LayoutChangeEvent) => setCellW(e.nativeEvent.layout.width / cells.length);

  // One fixed size for every cell, sized for a typical widest value ("000.0"), so the digits
  // never resize while dragging. Only a value longer than that shrinks everything.
  const commonSize = Math.min(fitSize(SIZE_TEMPLATE, cellW), ...cells.map((c) => fitSize(c.text, cellW)));

  return (
    <View
      onLayout={onLayout}
      style={[styles.ticket, { borderColor: color.glassBorder, borderRadius: radius.lg }]}
      testID="set-ticket"
    >
      {cells.map((cell, i) => {
        const size = commonSize;
        const on = cell.field === active;
        return (
          <React.Fragment key={cell.field}>
            {i > 0 ? (
              <View pointerEvents="none" style={styles.dividerWrap}>
                <View style={[styles.divider, { borderColor: color.lineStrong }]} />
                <Mono style={[styles.glyph, { color: color.textDim, backgroundColor: color.sheet }]}>
                  {cells[i - 1]!.field === 'kg' && cell.field === 'reps' ? '×' : '·'}
                </Mono>
              </View>
            ) : null}
            <Pressable
              testID={`ticket-${cell.field}`}
              accessibilityRole="button"
              accessibilityLabel={on ? `Edit ${cell.label}` : `${cell.label} ${cell.text}`}
              accessibilityState={{ selected: on }}
              onPress={() => (on ? onEditStart() : onSelect(cell.field))}
              style={[styles.cell, on ? { backgroundColor: color.glassFill } : null]}
            >
              <Mono style={{ fontSize: 11, color: color.textDim }}>{cell.label}</Mono>
              {on && editing ? (
                <TextInput
                  testID="dial-input"
                  value={draft}
                  onChangeText={onDraftChange}
                  keyboardType="decimal-pad"
                  autoFocus
                  selectTextOnFocus
                  onSubmitEditing={onEditCommit}
                  onBlur={onEditCommit}
                  style={[styles.input, { fontFamily: font.displayHeavy, color: color.text }]}
                />
              ) : on ? (
                <RollingDigits text={cell.text} size={size} color={color.text} fontFamily={font.displayHeavy} testID="dial-readout" />
              ) : (
                <Text
                  allowFontScaling={false}
                  style={{ height: VALUE_H, lineHeight: VALUE_H, fontSize: size, fontFamily: font.displayHeavy, color: color.textDim }}
                >
                  {cell.text}
                </Text>
              )}
            </Pressable>
          </React.Fragment>
        );
      })}
      {cellW > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.underline,
            { width: cellW - CELL_PAD_X * 2, left: CELL_PAD_X, backgroundColor: color.signal },
            underline,
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  ticket: { flexDirection: 'row', borderWidth: 1, overflow: 'hidden' },
  cell: { flex: 1, paddingVertical: 12, paddingHorizontal: CELL_PAD_X },
  dividerWrap: { width: 0, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  divider: { position: 'absolute', top: 0, bottom: 0, borderLeftWidth: 1, borderStyle: 'dashed' },
  glyph: { fontSize: 14, paddingVertical: 2 },
  input: { height: VALUE_H, fontSize: VALUE_H, paddingVertical: 0 },
  underline: { position: 'absolute', bottom: 0, height: UNDERLINE_H },
});
