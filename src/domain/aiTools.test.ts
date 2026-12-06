import { chatItems, historyRows, coachErrorText, latestFollowUps, withoutPendingTools, describeSets, limitedJson, needsRetry, parseProposal, proposalToRoutine, splitFollowUps, toolRoundLabel, lookupLabel, turnAnswered } from './aiTools';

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
    expect(toolRoundLabel(['recent_workouts', 'recent_workouts', 'get_profile'])).toBe('Checked your workouts, settings');
  });
});

describe('chatItems', () => {
  it('shows text, one tools line per round and a card per proposal, and hides thinking and results', () => {
    const items = chatItems([
      { id: 'm0', role: 'user', content: 'Today is 2026-12-06.\n\nhow is bench?' },
      {
        id: 'm1',
        role: 'assistant',
        content: [
          { type: 'thinking', thinking: 'x', signature: 's' },
          { type: 'tool_use', id: 'a', name: 'recent_workouts', input: {} },
          { type: 'tool_use', id: 'b', name: 'recent_workouts', input: {} },
        ],
      },
      { id: 'm2', role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: '{}' }] },
      {
        id: 'm3',
        role: 'assistant',
        content: [
          { type: 'text', text: 'Up 5 kg.' },
          { type: 'tool_use', id: 'p', name: 'propose_routine', input: {} },
        ],
      },
    ]);
    expect(items).toEqual([
      { kind: 'user', key: 'm0', text: 'how is bench?' },
      { kind: 'assistant', key: 'm3:text', text: 'Up 5 kg.', followUps: [] },
      { kind: 'tools', key: 'm1:tools', label: 'Checked your workouts' },
      { kind: 'proposal', key: 'm3:p', toolUseId: 'p' },
    ]);
  });
});

describe('chatItems follow-ups and ordering', () => {
  const msgs = [
    { id: 'u', role: 'user' as const, content: 'q' },
    { id: 'a', role: 'assistant' as const, content: [{ type: 'tool_use', id: 't', name: 'get_profile', input: {} }] },
    { id: 'r', role: 'user' as const, content: [{ type: 'tool_result', tool_use_id: 't', content: '{}' }] },
    { id: 'b', role: 'assistant' as const, content: [{ type: 'text', text: 'Hi.\nFOLLOWUPS: one? | two?' }] },
  ];
  it('strips the line, exposes follow-ups, and puts the tools line after its answer', () => {
    expect(chatItems(msgs)).toEqual([
      { kind: 'user', key: 'u', text: 'q' },
      { kind: 'assistant', key: 'b:text', text: 'Hi.', followUps: ['one?', 'two?'] },
      { kind: 'tools', key: 'a:tools', label: 'Checked your settings' },
    ]);
  });
  it('keeps a tools line with no answer after it where it is', () => {
    expect(chatItems(msgs.slice(0, 3)).map((i) => i.kind)).toEqual(['user', 'tools']);
  });
});

describe('splitFollowUps', () => {
  it('parses the last line', () => {
    expect(splitFollowUps('Answer.\n\nfollowups:  a? |  b?  \n\n')).toEqual({ text: 'Answer.', followUps: ['a?', 'b?'] });
  });
  it('keeps at most 2 and drops empties', () => {
    expect(splitFollowUps('x\nFOLLOWUPS: a | | b | c').followUps).toEqual(['a', 'b']);
  });
  it('leaves text unchanged when missing or malformed', () => {
    expect(splitFollowUps('Plain.')).toEqual({ text: 'Plain.', followUps: [] });
    expect(splitFollowUps('FOLLOWUPS: \nmore')).toEqual({ text: 'FOLLOWUPS: \nmore', followUps: [] });
    expect(splitFollowUps('x\nFOLLOWUPS: | ')).toEqual({ text: 'x\nFOLLOWUPS: | ', followUps: [] });
  });
});

describe('needsRetry', () => {
  it('is true only when the last message is the user', () => {
    expect(needsRetry([])).toBe(false);
    expect(needsRetry([{ role: 'user', content: 'x' }])).toBe(true);
    expect(needsRetry([{ role: 'user', content: 'x' }, { role: 'assistant', content: [] }])).toBe(false);
  });
});

describe('describeSets', () => {
  const kg = (n: number) => String(n);
  it('groups identical sets', () => {
    expect(describeSets([{ reps: 5, weightKg: 60 }, { reps: 5, weightKg: 60 }, { reps: 5, weightKg: 60 }], 'kg', kg)).toBe('3 × 5 @ 60 kg');
  });
  it('lists different sets and time or distance', () => {
    expect(describeSets([{ reps: 8 }, { reps: 6, weightKg: 20 }], 'kg', kg)).toBe('8 · 6 @ 20 kg');
    expect(describeSets([{ durationSec: 60 }], 'kg', kg)).toBe('60 s');
    expect(describeSets([{ distanceM: 400, durationSec: 90 }], 'kg', kg)).toBe('90 s · 400 m');
  });
});

describe('coachErrorText', () => {
  it('maps the known cases', () => {
    expect(coachErrorText(0, 'x')).toBe('Needs internet');
    expect(coachErrorText(503, 'ai_not_configured')).toContain("isn't set up");
    expect(coachErrorText(429, 'daily_limit')).toContain('limit');
    expect(coachErrorText(429, 'rate_limited')).toContain('busy');
    expect(coachErrorText(502, 'ai_unavailable')).toContain("couldn't answer");
    expect(coachErrorText(undefined, 'no such table: ai_messages')).toBe("The coach couldn't answer: no such table: ai_messages");
  });
});

describe('latestFollowUps', () => {
  const a = (key: string, followUps: string[]) => ({ kind: 'assistant' as const, key, text: 'x', followUps });
  it('takes the latest answer, past tool lines', () => {
    expect(latestFollowUps([a('1', ['old']), { kind: 'user', key: 'u', text: 'q' }, a('2', ['new']), { kind: 'tools', key: 't', label: 'Checked' }])).toEqual(['new']);
  });
  it('is empty once a newer question follows', () => {
    expect(latestFollowUps([a('1', ['old']), { kind: 'user', key: 'u', text: 'q' }])).toEqual([]);
    expect(latestFollowUps([])).toEqual([]);
  });
});

describe('historyRows', () => {
  const now = new Date(2026, 11, 6, 15, 0).getTime();
  const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
  it('groups today and earlier, newest first, with time or date', () => {
    const rows = historyRows(
      [
        { id: 'a', updatedAt: at(4, 9) },
        { id: 'b', updatedAt: at(6, 8, 5) },
        { id: 'c', updatedAt: at(6, 14, 30) },
      ],
      now,
    );
    expect(rows.map((r) => (r.kind === 'label' ? r.label : `${r.chat.id}@${r.when}`))).toEqual([
      'TODAY', 'c@14:30', 'b@08:05', 'EARLIER', 'a@04.12',
    ]);
  });
  it('omits empty groups', () => {
    expect(historyRows([], now)).toEqual([]);
    expect(historyRows([{ id: 'a', updatedAt: at(1, 9) }], now).map((r) => r.kind)).toEqual(['label', 'chat']);
  });
});

describe('lookupLabel', () => {
  const use = (name: string) => ({ type: 'tool_use', id: 'u', name, input: {} });
  it('says Thinking before any lookup', () => {
    expect(lookupLabel([{ role: 'user', content: 'hi' }])).toBe('Thinking');
  });
  it('names the latest lookup of this turn only', () => {
    const msgs = [
      { role: 'user' as const, content: 'q1' },
      { role: 'assistant' as const, content: [use('get_profile')] },
      { role: 'user' as const, content: [{ type: 'tool_result' }] },
      { role: 'assistant' as const, content: [{ type: 'text', text: 'a' }] },
      { role: 'user' as const, content: 'q2' },
    ];
    expect(lookupLabel(msgs)).toBe('Thinking');
    expect(lookupLabel([...msgs, { role: 'assistant', content: [use('recent_workouts')] }])).toBe('Checking your workouts');
  });
});

describe('turnAnswered', () => {
  it('is true only when the last message is a reply without a lookup', () => {
    expect(turnAnswered([])).toBe(false);
    expect(turnAnswered([{ role: 'user', content: 'q' }])).toBe(false);
    expect(turnAnswered([{ role: 'assistant', content: [{ type: 'tool_use', id: 'u', name: 'get_profile' }] }])).toBe(false);
    expect(turnAnswered([{ role: 'assistant', content: [{ type: 'text', text: 'a' }] }])).toBe(true);
  });
});

describe('withoutPendingTools', () => {
  it('drops trailing tool lines only', () => {
    const u = { kind: 'user' as const, key: 'u', text: 'q' };
    const t = { kind: 'tools' as const, key: 't', label: 'Checked' };
    expect(withoutPendingTools([u, t, t])).toEqual([u]);
    expect(withoutPendingTools([t, u])).toEqual([t, u]);
  });
});
