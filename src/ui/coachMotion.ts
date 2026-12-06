import {
  Easing,
  useAnimatedStyle,
  withDelay,
  withSequence,
  withTiming,
  type EntryAnimationsValues,
  type LayoutAnimation,
  type SharedValue,
} from 'react-native-reanimated';
import { LIQUID_EASE, LIQUID_MS } from './liquid';

// Coach tab motion (DESIGN.md §5, "Coach motion"). Everything runs on the UI thread; nothing loops.

/** The liquid curve as a plain function, for per-frame maths inside worklets (LIQUID_EASE is a factory for withTiming). */
export const LIQUID_FN = Easing.bezierFn(0.3, 0.7, 0.2, 1);

/** Height of the thinking frame; the answer frame stretches from it. */
export const THINK_H = 42;

const timing = (v: number, ms = LIQUID_MS, delay = 0) => {
  'worklet';
  return withDelay(delay, withTiming(v, { duration: ms, easing: LIQUID_EASE }));
};
const step = (v: number, share: number) => {
  'worklet';
  return withTiming(v, { duration: LIQUID_MS * share, easing: LIQUID_EASE });
};

/** Rises 14 px while fading in, `delayMs` late. */
export function riseIn(delayMs: number, dy = 14) {
  return (): LayoutAnimation => {
    'worklet';
    return {
      initialValues: { opacity: 0, transform: [{ translateY: dy }] },
      animations: { opacity: timing(1, LIQUID_MS, delayMs), transform: [{ translateY: timing(0, LIQUID_MS, delayMs) }] },
    };
  };
}

/** Sinks 20 px squashed while fading out (the starters when a question is sent). */
export function sinkOut(index: number) {
  return (): LayoutAnimation => {
    'worklet';
    return {
      initialValues: { opacity: 1, transform: [{ translateY: 0 }, { scaleY: 1 }] },
      animations: { opacity: timing(0, 200, index * 20), transform: [{ translateY: timing(20, 200, index * 20) }, { scaleY: timing(0.9, 200, index * 20) }] },
    };
  };
}

/** The user's bubble pours in from the composer: flat, stretches tall, settles. Origin is its bottom right corner. */
export function pourIn(): LayoutAnimation {
  'worklet';
  const through = (mid: number, end: number) => withSequence(step(mid, 0.6), step(end, 0.4));
  return {
    initialValues: { opacity: 0, transform: [{ translateY: 40 }, { scaleX: 1.06 }, { scaleY: 0.6 }] },
    animations: {
      opacity: withTiming(1, { duration: LIQUID_MS * 0.6, easing: LIQUID_EASE }),
      transform: [{ translateY: withTiming(0, { duration: LIQUID_MS, easing: LIQUID_EASE }) }, { scaleX: through(0.98, 1) }, { scaleY: through(1.04, 1) }],
    },
  };
}

/** A bracket corner flies in from the frame's centre: (dx, dy) is its offset from the corner to the centre. */
export function cornerIn(dx: number, dy: number) {
  return (): LayoutAnimation => {
    'worklet';
    return {
      initialValues: { opacity: 0, transform: [{ translateX: dx }, { translateY: dy }, { scale: 0.4 }] },
      animations: {
        opacity: timing(1),
        transform: [{ translateX: timing(0) }, { translateY: timing(0) }, { scale: timing(1) }],
      },
    };
  };
}

/** The answer frame stretches from the thinking frame's height to its own. */
export function stretchIn(values: EntryAnimationsValues): LayoutAnimation {
  'worklet';
  return {
    initialValues: { height: Math.min(THINK_H, values.targetHeight) },
    animations: { height: timing(values.targetHeight) },
  };
}

/** Delete a chat row: squashes flat, then slides left shrinking and fading, 240 ms. */
export function rowDelete(): LayoutAnimation {
  'worklet';
  const d = 240;
  const part = (v: number, share: number) => withTiming(v, { duration: d * share, easing: LIQUID_EASE });
  return {
    initialValues: { opacity: 1, transform: [{ translateX: 0 }, { scaleX: 1 }, { scaleY: 1 }] },
    animations: {
      opacity: withSequence(part(0.8, 0.35), part(0, 0.65)),
      transform: [
        { translateX: withSequence(part(0, 0.35), part(-60, 0.65)) },
        { scaleX: withSequence(part(1.03, 0.35), part(0.9, 0.65)) },
        { scaleY: withSequence(part(0.7, 0.35), part(0.4, 0.65)) },
      ],
    },
  };
}

// --- Chat <-> History "title roll" ---------------------------------------------------------------
// One clock `t` (ms, 0..SWITCH_MS) runs linearly on the UI thread; every element derives its own
// eased window from it. `open` is 1 while the clock moves towards History, 0 while it moves back.

export const SWITCH_MS = 440;

export interface PageSwitch {
  t: SharedValue<number>;
  open: SharedValue<number>;
}

/** Eased 0..1 progress of the window [start, start + dur] ms. */
export function win(t: number, start: number, dur: number): number {
  'worklet';
  const x = Math.min(1, Math.max(0, (t - start) / dur));
  return LIQUID_FN(x);
}

/** How present an element is (1 = at rest, 0 = gone) while the clock `t` runs. `leaving` is true for the page that is going out. */
function presence(sw: PageSwitch, onHistory: boolean, outStart: number, outDur: number, inStart: number, inDur: number): number {
  'worklet';
  const toHistory = sw.open.value === 1;
  const leaving = toHistory !== onHistory;
  return leaving ? 1 - win(sw.t.value, outStart, outDur) : win(sw.t.value, inStart, inDur);
}

/** The page title. Out: rolls up and fades. In: rolls in from below with a slight stretch, then settles. */
export function useTitleRoll(sw: PageSwitch, onHistory: boolean) {
  return useAnimatedStyle(() => {
    const toHistory = sw.open.value === 1;
    const leaving = toHistory !== onHistory;
    if (leaving) {
      const p = win(sw.t.value, 0, 220);
      return { opacity: 1 - p, transform: [{ translateY: -26 * p }, { scaleY: 1 + 0.15 * p }] };
    }
    const x = Math.min(1, Math.max(0, (sw.t.value - 80) / LIQUID_MS));
    const p = LIQUID_FN(x);
    // 30 px below and squashed, overshoots 3 px up at 60%, then rests.
    const y = x < 0.6 ? 30 - 33 * LIQUID_FN(x / 0.6) : -3 + 3 * LIQUID_FN((x - 0.6) / 0.4);
    const s = x < 0.6 ? 0.7 + 0.35 * LIQUID_FN(x / 0.6) : 1.05 - 0.05 * LIQUID_FN((x - 0.6) / 0.4);
    return { opacity: p, transform: [{ translateY: y }, { scaleY: s }] };
  });
}

/** Chat items and history rows. Out: sink 28 px squashed, reverse stagger (`rank` 0 goes first). In: rise 14 px, 30 ms apart. */
export function usePageItem(sw: PageSwitch, onHistory: boolean, rank: number, inIndex: number) {
  return useAnimatedStyle(() => {
    const toHistory = sw.open.value === 1;
    const leaving = toHistory !== onHistory;
    if (leaving) {
      const p = win(sw.t.value, rank * 25, 200);
      return { opacity: 1 - p, transform: [{ translateY: 28 * p }, { scaleY: 1 - 0.08 * p }] };
    }
    const p = win(sw.t.value, 100 + inIndex * 20, 240);
    return { opacity: p, transform: [{ translateY: 14 * (1 - p) }] };
  });
}

/** The composer (chat) and New chat button (history): drop 60 px going out, rise from 60 px coming in. */
export function usePageDock(sw: PageSwitch, onHistory: boolean) {
  return useAnimatedStyle(() => {
    const p = presence(sw, onHistory, 0, 220, 100, LIQUID_MS);
    return { opacity: p, transform: [{ translateY: 60 * (1 - p) }] };
  });
}

/** The header icons (chat): shrink and fade out, grow back in. */
export function usePageIcons(sw: PageSwitch, onHistory: boolean) {
  return useAnimatedStyle(() => {
    const p = presence(sw, onHistory, 0, 180, 100, 240);
    return { opacity: p, transform: [{ scale: 0.6 + 0.4 * p }] };
  });
}

/** Plain fade (the `‹ CHAT` back link). */
export function usePageFade(sw: PageSwitch, onHistory: boolean) {
  return useAnimatedStyle(() => ({ opacity: presence(sw, onHistory, 0, 150, 100, 200) }));
}
