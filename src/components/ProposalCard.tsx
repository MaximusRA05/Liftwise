import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useDb } from '../db/DbProvider';
import { setProposalStatus, type StoredProposal } from '../db/repos/ai';
import { getExercise } from '../db/repos/exercises';
import { saveRoutine } from '../db/repos/routines';
import { describeSets, parseProposal, proposalToRoutine } from '../domain/aiTools';
import { formatWeight } from '../domain/units';
import type { Unit } from '../domain/types';
import { useAccount } from '../sync/useAccount';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from '../ui/Glass';
import { GlossButton } from '../ui/GlossButton';
import { LIQUID_EASE } from '../ui/liquid';
import { Mono } from '../ui/Mono';
import { PourButton } from '../ui/PourButton';
import { Sheen } from '../ui/Sheen';

/** How long the saved moment plays before the card settles into its SAVED caption. */
const SAVED_MOMENT_MS = 750;

// Module-level so the React Compiler lint sees no shared-value writes inside the component.
function fadeAway(v: SharedValue<number>): void {
  v.value = withTiming(1, { duration: 200, easing: LIQUID_EASE });
}

/** A routine the coach proposes. Nothing is written until Save routine is tapped. */
export function ProposalCard({ proposal, unit, onChanged }: { proposal: StoredProposal; unit: Unit; onChanged: () => void }) {
  const db = useDb();
  const { color, font } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const gone = useSharedValue(0);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (settle.current) clearTimeout(settle.current); }, []);
  const dismissStyle = useAnimatedStyle(() => ({ opacity: 1 - gone.value, transform: [{ translateX: -8 * gone.value }] }));
  const parsed = parseProposal(proposal.payload);
  if (!parsed.ok) return null;
  const p = parsed.value;

  const save = () => {
    const draft = proposalToRoutine(p, (id) => getExercise(db, id));
    if (!draft.ok) {
      setError(draft.error);
      return;
    }
    try {
      const routine = saveRoutine(db, draft.value);
      setProposalStatus(db, proposal.id, 'saved', routine.id);
      void useAccount.getState().syncNow(db);
      // The row is saved already. Play the moment, then let the card reload into its SAVED caption.
      setSaved(true);
      fadeAway(gone);
      settle.current = setTimeout(onChanged, SAVED_MOMENT_MS);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the routine.');
    }
  };
  const dismiss = () => {
    setProposalStatus(db, proposal.id, 'dismissed');
    onChanged();
  };

  return (
    <Glass style={styles.card} testID={`proposal-${proposal.id}`}>
      <Mono style={[styles.caption, { color: color.textDim }]}>{p.routineId ? 'CHANGE ROUTINE' : 'NEW ROUTINE'}</Mono>
      <Text style={{ fontFamily: font.display, fontSize: 20, color: color.text, textTransform: 'uppercase' }}>{p.name}</Text>
      {p.exercises.map((e, i) => (
        <View key={i} style={styles.exercise}>
          <Text style={{ fontFamily: font.uiBold, fontSize: 13, color: color.text }}>{getExercise(db, e.exerciseId)?.name ?? 'Unknown exercise'}</Text>
          <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.textDim }}>
            {describeSets(e.sets, unit, (kg) => formatWeight(kg, unit))}
          </Text>
        </View>
      ))}
      {proposal.status === 'pending' ? (
        <View style={styles.actions}>
          {saved ? <PourButton label="Save routine" done="Saved" /> : <GlossButton label="Save routine" onPress={save} testID="proposal-save" />}
          <Animated.View pointerEvents={saved ? 'none' : 'auto'} style={dismissStyle}>
            <GlossButton label="Dismiss" variant="ghost" onPress={dismiss} testID="proposal-dismiss" />
          </Animated.View>
        </View>
      ) : (
        <Mono style={[styles.caption, { color: color.textDim, marginTop: 12 }]}>{proposal.status === 'saved' ? 'SAVED' : 'DISMISSED'}</Mono>
      )}
      {saved ? <Sheen playOnMount delay={150} strength={0.5} /> : null}
      {error ? <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.textDim, marginTop: 8 }}>{error}</Text> : null}
    </Glass>
  );
}

const styles = StyleSheet.create({
  card: { padding: 12, marginTop: 8 },
  caption: { fontSize: 10, marginBottom: 4 },
  exercise: { marginTop: 8 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
});
