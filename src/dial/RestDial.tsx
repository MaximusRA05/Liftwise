import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { shouldBuzzOnExpiry } from '../domain/restTimer';
import { useTheme } from '../theme/ThemeProvider';
import { ChromeText } from '../ui/ChromeText';
import { Glass } from '../ui/Glass';
import { GlossButton } from '../ui/GlossButton';
import { Mono } from '../ui/Mono';

const VIEW_W = 278;
const VIEW_H = 300;
const CX = 139;
const CY = 170;
const RADIUS = 125;
/** The arc sweeps 240 degrees: -120 at zero seconds, +120 at the full rest length. */
const SPAN_DEG = 120;
const TICK_EVERY_SEC = 2;
const MAJOR_EVERY_SEC = 30;
const ADJUST_SEC = 15;
/** Horizontal drag distance that counts as one 15 s step. */
const DRAG_PX_PER_STEP = 40;

export interface NextCard {
  /** 1-based ordinal of the focused set within its exercise. */
  ordinal: number;
  total: number;
  /** e.g. "Bench Press · 82.5 kg × 8". */
  title: string;
}

/** m:ss for a number of seconds. Partial seconds round up, so the readout never shows 0:00 early. */
export function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function angleOf(sec: number, total: number): number {
  return ((-SPAN_DEG + (2 * SPAN_DEG * sec) / total) * Math.PI) / 180;
}

function point(radius: number, angle: number): { x: number; y: number } {
  return { x: CX + radius * Math.sin(angle), y: CY - radius * Math.cos(angle) };
}

export interface RestDialProps {
  remainingSec: number;
  totalSec: number;
  /** Receives a change in seconds: -15 or +15 from the buttons, or a multiple of 15 from a drag. */
  onAdjust(deltaSec: number): void;
  onSkip(): void;
  next?: NextCard | null;
}

/** The rest timer dial. Ticks fade as the rest runs down, and the red needle marks the remaining time. */
export function RestDial({ remainingSec, totalSec, onAdjust, onSkip, next = null }: RestDialProps) {
  const { color, font } = useTheme();
  const total = Math.max(1, totalSec);
  // The needle cannot leave the arc, so a time past the full length (after +15 s) pins it to the end.
  const left = Math.min(total, Math.max(0, Math.ceil(remainingSec)));

  // A horizontal drag adds or removes 15 s per DRAG_PX_PER_STEP, applied once when the gesture ends.
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-8, 8])
        .onEnd((e) => {
          'worklet';
          const steps = Math.round(e.translationX / DRAG_PX_PER_STEP);
          if (steps !== 0) scheduleOnRN(onAdjust, steps * ADJUST_SEC);
        }),
    [onAdjust],
  );

  const ticks: React.ReactElement[] = [];
  const labels: React.ReactElement[] = [];
  for (let s = 0; s <= total; s += TICK_EVERY_SEC) {
    const angle = angleOf(s, total);
    const major = s % MAJOR_EVERY_SEC === 0;
    const outer = point(RADIUS, angle);
    const inner = point(RADIUS - (major ? 20 : 11), angle);
    const lit = s <= left;
    ticks.push(
      <Line
        key={`t${s}`}
        x1={outer.x}
        y1={outer.y}
        x2={inner.x}
        y2={inner.y}
        stroke={color.text}
        strokeOpacity={lit ? (major ? 0.95 : 0.6) : 0.12}
        strokeWidth={major ? 1.8 : 1.1}
      />,
    );
    if (major) {
      const at = point(RADIUS + 14, angle);
      labels.push(
        <SvgText
          key={`l${s}`}
          x={at.x}
          y={at.y + 3}
          fill={color.text}
          fillOpacity={0.45}
          fontSize={9}
          fontFamily={font.mono}
          textAnchor="middle"
        >
          {formatClock(s)}
        </SvgText>,
      );
    }
  }

  const needleOuter = point(RADIUS + 4, angleOf(left, total));
  const needleInner = point(RADIUS - 34, angleOf(left, total));

  return (
    <View testID="rest-dial" style={styles.root}>
      <Mono style={styles.label}>REST:[ON]</Mono>

      <GestureDetector gesture={pan}>
        <View style={styles.dial}>
          <Svg width="100%" height={VIEW_H} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}>
            {ticks}
            {labels}
            <Line
              x1={needleOuter.x}
              y1={needleOuter.y}
              x2={needleInner.x}
              y2={needleInner.y}
              stroke={color.signal}
              strokeWidth={2}
            />
            <Circle cx={needleOuter.x} cy={needleOuter.y} r={3.5} fill={color.signal} />
          </Svg>
          <View pointerEvents="none" style={styles.readout}>
            <View style={styles.readoutBox}>
              <ChromeText size={64}>{formatClock(remainingSec)}</ChromeText>
            </View>
          </View>
        </View>
      </GestureDetector>

      <View style={styles.adjustRow}>
        <Pressable
          testID="rest-minus"
          accessibilityRole="button"
          accessibilityLabel="Remove 15 seconds"
          onPress={() => onAdjust(-ADJUST_SEC)}
          hitSlop={12}
        >
          <Mono style={styles.adjust}>−15S</Mono>
        </Pressable>
        <Mono style={styles.dots}>· · ·</Mono>
        <Pressable
          testID="rest-plus"
          accessibilityRole="button"
          accessibilityLabel="Add 15 seconds"
          onPress={() => onAdjust(ADJUST_SEC)}
          hitSlop={12}
        >
          <Mono style={styles.adjust}>+15S</Mono>
        </Pressable>
      </View>

      {next ? (
        <Glass style={styles.next}>
          <Mono style={[styles.nextKey, { color: color.textDim }]}>{`NEXT:[SET ${next.ordinal} / ${next.total}]`}</Mono>
          <Text style={[styles.nextTitle, { fontFamily: font.display, color: color.text }]}>
            {next.title.toUpperCase()}
          </Text>
        </Glass>
      ) : null}

      <View style={styles.skip}>
        <GlossButton label="Skip" variant="ghost" onPress={onSkip} testID="rest-skip" />
      </View>
    </View>
  );
}

export interface RestBarProps {
  remainingSec: number;
  totalSec: number;
  /** Epoch ms when the rest ends, and the time this render saw. Together they gate the expiry haptic. */
  endsAt: number;
  now: number;
  haptics: boolean;
  next?: NextCard | null;
  onAdjust(deltaSec: number): void;
  onSkip(): void;
  /** Called once when the rest runs out. The screen clears the rest here. */
  onExpire(): void;
  /** Reports the bar's rendered height, so the list can reserve room for it. */
  onHeightChange?(height: number): void;
}

/** Compact glass bar pinned to the bottom of the workout screen. Tap it to open the full dial. */
export function RestBar(props: RestBarProps) {
  const { color, font } = useTheme();
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(false);
  const done = props.remainingSec <= 0;

  // The effect reads the latest props through this ref, so it only runs when `done` flips.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    if (!done) return;
    const { haptics, onExpire, endsAt, now } = latest.current;
    // A late observation means the app was backgrounded. The notification was the alert then.
    if (haptics && shouldBuzzOnExpiry(endsAt, now)) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => undefined);
    onExpire();
  }, [done]);

  return (
    <View
      testID="rest-bar"
      pointerEvents="box-none"
      style={[styles.anchor, { bottom: insets.bottom + 12 }]}
      onLayout={(e) => props.onHeightChange?.(e.nativeEvent.layout.height)}
    >
      <Glass style={styles.bar}>
        {expanded ? (
          <>
            <RestDial
              remainingSec={props.remainingSec}
              totalSec={props.totalSec}
              onAdjust={props.onAdjust}
              onSkip={props.onSkip}
              next={props.next}
            />
            <Pressable
              testID="rest-collapse"
              accessibilityRole="button"
              accessibilityLabel="Collapse rest timer"
              onPress={() => setExpanded(false)}
              style={styles.collapse}
            >
              <Mono style={{ fontSize: 10, color: color.textDim }}>COLLAPSE</Mono>
            </Pressable>
          </>
        ) : (
          <View style={styles.header}>
            <Pressable
              testID="rest-toggle"
              accessibilityRole="button"
              accessibilityLabel="Expand rest timer"
              onPress={() => setExpanded(true)}
              style={styles.headerTap}
            >
              <Mono style={{ fontSize: 10, color: color.textDim }}>REST:[ON]</Mono>
              <Text style={{ fontFamily: font.display, fontSize: 26, color: color.text, marginLeft: 10 }}>
                {formatClock(props.remainingSec)}
              </Text>
            </Pressable>
            <GlossButton label="Skip" variant="ghost" onPress={props.onSkip} testID="rest-skip-bar" />
          </View>
        )}
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: 'absolute',
    left: 12,
    right: 12,
  },
  bar: {
    padding: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  root: {
    alignItems: 'stretch',
  },
  label: {
    fontSize: 10,
    opacity: 0.55,
    alignSelf: 'center',
  },
  dial: {
    height: VIEW_H,
    width: '100%',
  },
  readout: {
    position: 'absolute',
    top: 150,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  readoutBox: {
    width: 200,
  },
  adjustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginTop: 4,
  },
  adjust: {
    fontSize: 11,
  },
  dots: {
    fontSize: 10,
    opacity: 0.55,
  },
  next: {
    borderRadius: 20,
    padding: 14,
    marginTop: 8,
  },
  nextKey: {
    fontSize: 10,
  },
  nextTitle: {
    fontSize: 22,
    marginTop: 4,
  },
  skip: {
    marginTop: 12,
    alignSelf: 'flex-start',
  },
  collapse: {
    alignSelf: 'center',
    marginTop: 10,
  },
});
