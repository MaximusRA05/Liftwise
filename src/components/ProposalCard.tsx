import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
import { Mono } from '../ui/Mono';

/** A routine the coach proposes. Nothing is written until Save routine is tapped. */
export function ProposalCard({ proposal, unit, onChanged }: { proposal: StoredProposal; unit: Unit; onChanged: () => void }) {
  const db = useDb();
  const { color, font } = useTheme();
  const [error, setError] = useState<string | null>(null);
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
      const saved = saveRoutine(db, draft.value);
      setProposalStatus(db, proposal.id, 'saved', saved.id);
      void useAccount.getState().syncNow(db);
      onChanged();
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
          <GlossButton label="Save routine" onPress={save} testID="proposal-save" />
          <GlossButton label="Dismiss" variant="ghost" onPress={dismiss} testID="proposal-dismiss" />
        </View>
      ) : (
        <Mono style={[styles.caption, { color: color.textDim, marginTop: 12 }]}>{proposal.status === 'saved' ? 'SAVED' : 'DISMISSED'}</Mono>
      )}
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
