export interface FlowExercise {
  id: string;
  group: string | null;
  sets: { id: string; completed: boolean }[];
}

export interface Focus {
  exerciseId: string;
  setId: string;
}

/**
 * The set that is still to be done, ignoring the one just completed.
 * The just-completed set is treated as done even if the caller has not yet marked it.
 */
function firstIncomplete(ex: FlowExercise, justCompleted: Focus): string | null {
  const set = ex.sets.find((s) => !s.completed && !(ex.id === justCompleted.exerciseId && s.id === justCompleted.setId));
  return set ? set.id : null;
}

/** Next focus after `justCompleted`, or null when nothing is left to do. */
export function nextFocus(exs: FlowExercise[], justCompleted: Focus): Focus | null {
  const current = exs.find((e) => e.id === justCompleted.exerciseId);
  if (!current) return null;

  if (current.group == null) {
    const idx = current.sets.findIndex((s) => s.id === justCompleted.setId);
    const laterSame = current.sets.slice(idx + 1).find((s) => !s.completed);
    if (laterSame) return { exerciseId: current.id, setId: laterSame.id };

    const pos = exs.indexOf(current);
    for (const ex of [...exs.slice(pos + 1), ...exs.slice(0, pos + 1)]) {
      const setId = firstIncomplete(ex, justCompleted);
      if (setId) return { exerciseId: ex.id, setId };
    }
    return null;
  }

  // Grouped: cycle through group members after the current one, wrapping round.
  const members = exs.filter((e) => e.group === current.group);
  const j = members.indexOf(current);
  for (let k = 1; k <= members.length; k++) {
    const ex = members[(j + k) % members.length];
    const setId = firstIncomplete(ex, justCompleted);
    if (setId) return { exerciseId: ex.id, setId };
  }
  return null;
}

/** Rest starts after a set, unless another grouped exercise still has a set left in this round. */
export function shouldStartRest(exs: FlowExercise[], justCompleted: Focus): boolean {
  const current = exs.find((e) => e.id === justCompleted.exerciseId);
  if (!current || current.group == null) return true;

  const round = current.sets.findIndex((s) => s.id === justCompleted.setId);
  return exs
    .filter((e) => e.group === current.group && e.id !== current.id)
    .every((e) => {
      const set = e.sets[round];
      return !set || set.completed;
    });
}
