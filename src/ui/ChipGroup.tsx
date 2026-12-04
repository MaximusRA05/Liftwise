import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { stretchFrame } from '../domain/liquid';
import { useTheme } from '../theme/ThemeProvider';
import { LIQUID_EASE, LIQUID_MS } from './liquid';
import { Metal } from './Metal';
import { Sheen } from './Sheen';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Pill {
  from: SharedValue<number>;
  fromWidth: SharedValue<number>;
  to: SharedValue<number>;
  toWidth: SharedValue<number>;
  t: SharedValue<number>;
  /** The pill's current left and width, derived from the other values. */
  frame: SharedValue<{ left: number; width: number; scaleY: number }>;
}

// Module-level so the React Compiler lint sees no shared-value writes inside the component.
function placePill(p: Pill, box: Box): void {
  cancelAnimation(p.t);
  p.from.value = box.x;
  p.fromWidth.value = box.w;
  p.to.value = box.x;
  p.toWidth.value = box.w;
  p.t.value = 1;
}

/** Retargets from the pill's current (possibly mid-stretch) shape, so a fast second tap never jumps. */
function movePill(p: Pill, box: Box): void {
  const cur = p.frame.value;
  cancelAnimation(p.t);
  p.from.value = cur.left;
  p.fromWidth.value = cur.width;
  p.to.value = box.x;
  p.toWidth.value = box.w;
  p.t.value = 0;
  p.t.value = withTiming(1, { duration: LIQUID_MS, easing: LIQUID_EASE });
}

/**
 * A row of single-select chips. One brushed-chrome pill sits behind the chips and slides to the
 * selected one, stretching and thinning on the way (DESIGN.md section 5). Each chip keeps the testID
 * `${testIDPrefix}-${value}`.
 */
export function ChipGroup<T extends string | number>({
  options,
  value,
  onChange,
  testIDPrefix,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange(v: T): void;
  testIDPrefix: string;
}) {
  const { color, font, radius, metal } = useTheme();
  const [boxes, setBoxes] = useState<Record<string, Box>>({});
  const from = useSharedValue(0);
  const fromWidth = useSharedValue(0);
  const to = useSharedValue(0);
  const toWidth = useSharedValue(0);
  const t = useSharedValue(1);
  const frame = useDerivedValue(() => stretchFrame(from.value, to.value, toWidth.value, t.value, fromWidth.value));
  const pill: Pill = { from, fromWidth, to, toWidth, t, frame };
  const placed = useRef(false);
  const lastValue = useRef<T>(value);

  const key = String(value);
  const box = boxes[key];
  const boxX = box?.x;
  const boxW = box?.w;
  const boxH = box?.h;

  useEffect(() => {
    if (boxX === undefined || boxW === undefined || boxH === undefined) return;
    const target = { x: boxX, y: 0, w: boxW, h: boxH };
    const changed = lastValue.current !== value;
    lastValue.current = value;
    if (!placed.current || !changed) {
      placed.current = true;
      placePill(pill, target);
    } else {
      movePill(pill, target);
    }
    // pill is rebuilt each render from stable shared values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, boxX, boxW, boxH]);

  const style = useAnimatedStyle(() => ({
    left: frame.value.left,
    width: frame.value.width,
    transform: [{ scaleY: frame.value.scaleY }],
  }));

  const onChipLayout = (k: string) => (e: LayoutChangeEvent) => {
    const { x, y, width, height } = e.nativeEvent.layout;
    setBoxes((prev) => {
      const old = prev[k];
      if (old && old.x === x && old.y === y && old.w === width && old.h === height) return prev;
      return { ...prev, [k]: { x, y, w: width, h: height } };
    });
  };

  return (
    <View style={styles.row}>
      {box ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.pill, { top: box.y, height: box.h, borderRadius: radius.pill }, style]}
        >
          <Metal height={box.h} />
          <Sheen trigger={options.findIndex((o) => o.value === value)} />
        </Animated.View>
      ) : null}
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            testID={`${testIDPrefix}-${String(o.value)}`}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            onLayout={onChipLayout(String(o.value))}
            hitSlop={6}
            style={[
              styles.chip,
              {
                borderRadius: radius.pill,
                borderColor: selected ? 'transparent' : color.glassBorder,
                backgroundColor: selected ? 'transparent' : color.glassFill,
              },
            ]}
          >
            <Text
              style={{
                fontFamily: font.mono,
                fontSize: 11,
                letterSpacing: 0.5,
                textTransform: 'uppercase',
                color: selected ? metal.ink : color.textDim,
              }}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  pill: {
    position: 'absolute',
    top: 0,
    overflow: 'hidden',
  },
  chip: {
    marginRight: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
});
