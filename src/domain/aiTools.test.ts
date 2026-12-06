import { limitedJson, parseProposal, proposalToRoutine, toolRoundLabel } from './aiTools';

const good = {
  name: ' Push ',
  exercises: [{ exerciseId: 'e1', sets: [{ reps: 5, weightKg: 100 }, { reps: 5 }], restSec: 90 }],
};

describe('parseProposal', () => {
  it('accepts a valid proposal and trims the name', () => {
    const r = parseProposal(good);
    expect(r).toEqual({
      ok: true,
      value: { name: 'Push', exercises: [{ exerciseId: 'e1', sets: [{ reps: 5, weightKg: 100 }, { reps: 5 }], restSec: 90 }] },
    });
  });
  it('keeps routineId', () => {
    const r = parseProposal({ ...good, routineId: 'r1' });
    expect(r.ok && r.value.routineId).toBe('r1');
  });
  it.each([
    [null],
    [{ ...good, name: '  ' }],
    [{ ...good, exercises: [] }],
    [{ ...good, exercises: [{ exerciseId: '', sets: [{}] }] }],
    [{ ...good, exercises: [{ exerciseId: 'e', sets: [] }] }],
    [{ ...good, exercises: [{ exerciseId: 'e', sets: [{ reps: 1.5 }] }] }],
    [{ ...good, exercises: [{ exerciseId: 'e', sets: [{ weightKg: -1 }] }] }],
    [{ ...good, exercises: [{ exerciseId: 'e', sets: [{ reps: 'x' }] }] }],
    [{ ...good, routineId: 4 }],
  ])('rejects bad input %#', (input) => {
    expect(parseProposal(input).ok).toBe(false);
  });
});

describe('proposalToRoutine', () => {
  const p = (parseProposal(good) as { ok: true; value: ReturnType<typeof Object> }).value as never;
  it('maps sets to targets and fills nulls', () => {
    const r = proposalToRoutine(p, (id) => ({ id }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.id).toBeUndefined();
    expect(r.value.exercises[0]!.restSec).toBe(90);
    expect(r.value.exercises[0]!.targets[1]).toEqual({ setType: 'normal', kg: null, reps: 5, rpe: null, durationSec: null, distanceM: null });
  });
  it('updates when routineId is set', () => {
    const r = proposalToRoutine({ ...(p as object), routineId: 'r1' } as never, (id) => ({ id }));
    expect(r.ok && r.value.id).toBe('r1');
  });
  it('fails when an exercise is gone', () => {
    const r = proposalToRoutine(p, () => null);
    expect(r).toEqual({ ok: false, error: 'Unknown exerciseId: e1' });
  });
});

describe('limitedJson', () => {
  it('passes small values through', () => {
    expect(limitedJson({ a: 1 })).toBe('{"a":1}');
  });
  it('drops list items from the end to fit', () => {
    const list = Array.from({ length: 100 }, (_, i) => ({ i, pad: 'x'.repeat(50) }));
    const out = limitedJson(list, 1000);
    expect(out.length).toBeLessThanOrEqual(1000);
    const parsed = JSON.parse(out);
    expect(parsed.truncated).toBe(true);
    expect(parsed.total).toBe(100);
    expect(parsed.items[0].i).toBe(0);
  });
  it('replaces an oversized non-list', () => {
    expect(JSON.parse(limitedJson({ s: 'x'.repeat(100) }, 50)).truncated).toBe(true);
  });
});

describe('toolRoundLabel', () => {
  it('dedupes', () => {
    expect(toolRoundLabel(['recent_workouts', 'recent_workouts', 'get_profile'])).toBe('Looked at recent workouts, your settings');
  });
});
