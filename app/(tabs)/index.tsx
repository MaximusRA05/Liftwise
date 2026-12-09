import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { LinearTransition, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDb } from '../../src/db/DbProvider';
import { deleteRoutine, listRoutines, reorderRoutines, type Routine } from '../../src/db/repos/routines';
import { REVEAL_OPEN_AT, REVEAL_WIDTH } from '../../src/domain/swipeDelete';
import { formatDuration } from '../../src/domain/units';
import { rowOut } from '../../src/exercises/motion';
import { LIQUID_EASE, LIQUID_MS } from '../../src/ui/liquid';
import { ActionMenu } from '../../src/ui/ActionMenu';
import { useTabBarSpace } from '../../src/navigation/GlassTabBar';
import { useTheme } from '../../src/theme/ThemeProvider';
import { ChromeText } from '../../src/ui/ChromeText';
import { Glass } from '../../src/ui/Glass';
import { GlossButton } from '../../src/ui/GlossButton';
import { Mono } from '../../src/ui/Mono';
import { RecChip } from '../../src/ui/RecChip';
import { useWorkout } from '../../src/workout/store';

export default function TrainScreen() {
  const db = useDb();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const { color, font } = useTheme();
  const workout = useWorkout((s) => s.workout);
  const start = useWorkout((s) => s.start);
  const startFromRoutine = useWorkout((s) => s.startFromRoutine);
  const [routines, setRoutines] = useState<Routine[]>(() => listRoutines(db));
  // The card resting open (swiped), and the routine awaiting a delete confirm.
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const deletedRef = useRef<string | null>(null);

  // Reload on focus so routines saved or deleted in the editor show up when this tab is shown again.
  useFocusEffect(
    useCallback(() => {
      setRoutines(listRoutines(db));
    }, [db]),
  );

  const open = () => router.push('/workout');

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= routines.length) return;
    const next = [...routines];
    [next[index], next[target]] = [next[target], next[index]];
    reorderRoutines(db, next.map((r) => r.id));
    setRoutines(listRoutines(db));
  };

  const confirming = routines.find((r) => r.id === confirmId) ?? null;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={[styles.screen, { paddingTop: insets.top + 16, paddingBottom: tabSpace }]}>
        <ChromeText size={44}>TRAIN</ChromeText>

        {workout ? (
          <ResumeBanner name={workout.name} startedAt={workout.startedAt} onResume={open} />
        ) : (
          <GlossButton
            label="Start empty workout"
            onPress={() => {
              // A second tap can land before this button swaps to the resume banner: just open the workout.
              if (!useWorkout.getState().workout) start(db, {});
              open();
            }}
            testID="start-empty-workout"
          />
        )}

        <View style={styles.sectionHeader}>
          <Mono style={{ fontSize: 11, color: color.textDim }}>ROUTINES</Mono>
          <GlossButton label="New routine" variant="ghost" onPress={() => router.push('/routine/new')} testID="routine-new" />
        </View>

        {routines.length === 0 ? (
          <Text style={[styles.empty, { fontFamily: font.ui, color: color.textDim }]}>
            No routines yet. Create one to start a workout from a plan.
          </Text>
        ) : null}

        {routines.map((routine, index) => (
          <SwipeReveal
            key={routine.id}
            open={openId === routine.id}
            onOpen={() => setOpenId(routine.id)}
            onClosed={() => setOpenId((id) => (id === routine.id ? null : id))}
            onDelete={() => setConfirmId(routine.id)}
          >
          <RoutineCard
            routine={routine}
            canMoveUp={index > 0}
            canMoveDown={index < routines.length - 1}
            // Starting is refused while a workout is active, so the button is hidden then, as START EMPTY is.
            showStart={workout === null}
            onStart={() => {
              startFromRoutine(db, routine.id);
              open();
            }}
            onEdit={() => router.push(`/routine/${routine.id}`)}
            onMoveUp={() => move(index, -1)}
            onMoveDown={() => move(index, 1)}
          />
          </SwipeReveal>
        ))}
      </ScrollView>

      <ActionMenu
        visible={confirming !== null}
        title="DELETE ROUTINE?"
        message="The routine is removed from Train. Workouts started from it keep their sets."
        cancelLabel="Keep"
        testID="routine-delete-confirm"
        onClose={() => {
          // ActionMenu closes before it runs an action. Keep slides the card back; Delete lets it collapse instead.
          setConfirmId(null);
          setTimeout(() => {
            if (deletedRef.current === null) setOpenId(null);
            deletedRef.current = null;
          }, 0);
        }}
        actions={[
          {
            label: 'Delete',
            destructive: true,
            onPress: () => {
              if (!confirming) return;
              deletedRef.current = confirming.id;
              deleteRoutine(db, confirming.id);
              setOpenId(null);
              setRoutines(listRoutines(db));
            },
          },
        ]}
      />
    </View>
  );
}

function RoutineCard({
  routine,
  canMoveUp,
  canMoveDown,
  showStart,
  onStart,
  onEdit,
  onMoveUp,
  onMoveDown,
}: {
  routine: Routine;
  canMoveUp: boolean;
  canMoveDown: boolean;
  showStart: boolean;
  onStart(): void;
  onEdit(): void;
  onMoveUp(): void;
  onMoveDown(): void;
}) {
  const { color, font } = useTheme();
  const names = routine.exercises.map((e) => e.exercise.name).join(' · ');
  return (
    <Glass style={styles.card} testID={`routine-card-${routine.id}`}>
      <Text style={{ fontFamily: font.display, fontSize: 20, color: color.text, textTransform: 'uppercase' }}>{routine.name}</Text>
      <Mono style={{ fontSize: 10, color: color.textDim }}>{`${routine.exercises.length} EXERCISES`}</Mono>
      {names ? (
        <Text numberOfLines={2} style={{ fontFamily: font.ui, fontSize: 13, color: color.textDim }}>
          {names}
        </Text>
      ) : null}
      <View style={styles.cardRow}>
        <View style={styles.cardActions}>
          {showStart ? (
            <GlossButton label="Start" onPress={onStart} testID={`routine-start-${routine.id}`} />
          ) : null}
          <GlossButton label="Edit" variant="ghost" onPress={onEdit} testID={`routine-edit-${routine.id}`} />
        </View>
        <View style={styles.cardActions}>
          <ArrowButton label="Move up" glyph="↑" disabled={!canMoveUp} onPress={onMoveUp} testID={`routine-up-${routine.id}`} />
          <ArrowButton label="Move down" glyph="↓" disabled={!canMoveDown} onPress={onMoveDown} testID={`routine-down-${routine.id}`} />
        </View>
      </View>
    </Glass>
  );
}

const PILL_W = 84;
const PILL_H = 32;

interface Reveal {
  x: SharedValue<number>;
  start: SharedValue<number>;
}

function closeReveal(r: Reveal): void {
  r.x.value = withTiming(0, { duration: LIQUID_MS, easing: LIQUID_EASE });
}

// Module-level so the React Compiler lint sees no shared-value writes inside the component.
function buildReveal(r: Reveal, ev: { onOpen: () => void; onClosed: () => void }) {
  return Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-10, 10])
    .onStart(() => {
      'worklet';
      r.start.value = r.x.value;
    })
    .onUpdate((e) => {
      'worklet';
      r.x.value = Math.min(0, Math.max(-REVEAL_WIDTH * 1.5, r.start.value + e.translationX));
    })
    .onEnd(() => {
      'worklet';
      if (r.x.value <= -REVEAL_OPEN_AT) {
        r.x.value = withTiming(-REVEAL_WIDTH, { duration: LIQUID_MS, easing: LIQUID_EASE });
        scheduleOnRN(ev.onOpen);
      } else {
        r.x.value = withTiming(0, { duration: LIQUID_MS, easing: LIQUID_EASE });
        scheduleOnRN(ev.onClosed);
      }
    });
}

/**
 * Swipe a card left to reveal a glass DELETE pill under it. Past 50 px it rests open at 100 px,
 * otherwise it snaps back. `open` going false (another card opened, or Keep) slides it shut.
 * A removed card collapses (rowOut) and the cards below glide up.
 */
function SwipeReveal({
  open,
  onOpen,
  onClosed,
  onDelete,
  children,
}: {
  open: boolean;
  onOpen(): void;
  onClosed(): void;
  onDelete(): void;
  children: React.ReactNode;
}) {
  const { color, radius } = useTheme();
  const reveal: Reveal = { x: useSharedValue(0), start: useSharedValue(0) };
  // The gesture only flips state (setters are stable); the effects call the latest props through a ref.
  const [opens, setOpens] = useState(0);
  const [closes, setCloses] = useState(0);
  const latest = useRef({ onOpen, onClosed });
  useEffect(() => {
    latest.current = { onOpen, onClosed };
  });
  useEffect(() => {
    if (opens > 0) latest.current.onOpen();
  }, [opens]);
  useEffect(() => {
    if (closes > 0) latest.current.onClosed();
  }, [closes]);
  const pan = useMemo(
    () => buildReveal(reveal, { onOpen: () => setOpens((n) => n + 1), onClosed: () => setCloses((n) => n + 1) }),
    // Shared values are stable for the component's life; the gesture is built once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => {
    if (!open) closeReveal(reveal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: reveal.x.value }] }));
  const under = useAnimatedStyle(() => ({ opacity: Math.min(1, -reveal.x.value / 24) }));

  return (
    <Animated.View layout={LinearTransition.duration(LIQUID_MS).easing(LIQUID_EASE)} exiting={rowOut}>
      <Animated.View style={[styles.under, under]} pointerEvents={open ? 'auto' : 'none'}>
        <Pressable
          onPress={onDelete}
          accessibilityRole="button"
          accessibilityLabel="Delete routine"
          testID="routine-swipe-delete"
        >
          <Glass style={[styles.pill, { borderRadius: radius.pill }]}>
            <Mono style={{ fontSize: 10, color: color.text }}>DELETE</Mono>
          </Glass>
        </Pressable>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={slide}>{children}</Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

/** A small accessible arrow control for reordering. Disabled at the ends of the list. */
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

/** Shown while a workout is unfinished, so a killed app resumes where it left off. */
function ResumeBanner({ name, startedAt, onResume }: { name: string; startedAt: number; onResume: () => void }) {
  const { color, font } = useTheme();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <Glass style={styles.banner} testID="resume-banner">
      <Text style={{ fontFamily: font.display, fontSize: 20, color: color.text, textTransform: 'uppercase' }}>{name}</Text>
      <View style={styles.bannerRow}>
        <RecChip label={`REC ${formatDuration(Math.max(0, (now - startedAt) / 1000))}`} />
        <GlossButton label="Resume" onPress={onResume} testID="resume-workout" />
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  screen: {
    paddingHorizontal: 16,
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  empty: {
    fontSize: 14,
  },
  under: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 8,
    justifyContent: 'center',
  },
  pill: { width: PILL_W, height: PILL_H, alignItems: 'center', justifyContent: 'center' },
  card: {
    padding: 12,
    gap: 8,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  arrow: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    padding: 12,
    gap: 12,
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
