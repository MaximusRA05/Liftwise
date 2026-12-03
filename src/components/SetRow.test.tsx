import { fireEvent, render, screen } from '@testing-library/react-native';
import type { WSet } from '../db/repos/workouts';
import { SetRow } from './SetRow';

const durationSet: WSet = {
  id: 'set-1',
  position: 0,
  setType: 'normal',
  completed: false,
  completedAt: null,
  prs: [],
  kg: 5,
  reps: null,
  rpe: null,
  durationSec: 60,
  distanceM: null,
};

function props(overrides: Partial<React.ComponentProps<typeof SetRow>> = {}) {
  return {
    set: durationSet,
    exerciseType: 'duration' as const,
    unit: 'kg' as const,
    prev: null,
    onPressField: jest.fn(),
    onToggle: jest.fn(),
    onLongPress: jest.fn(),
    ...overrides,
  };
}

test('duration sets show TIME and +KG columns and no REPS', async () => {
  await render(<SetRow {...props()} />);
  expect(screen.getByLabelText('TIME')).toBeTruthy();
  expect(screen.getByLabelText('+KG')).toBeTruthy();
  expect(screen.queryByLabelText('REPS')).toBeNull();
});

test('pressing the check calls onToggle', async () => {
  const p = props();
  await render(<SetRow {...p} />);
  fireEvent.press(screen.getByTestId('set-toggle-set-1'));
  expect(p.onToggle).toHaveBeenCalledTimes(1);
});

test('a completed set with a heaviest PR shows the PR tag', async () => {
  await render(<SetRow {...props({ set: { ...durationSet, completed: true, prs: ['heaviest'] } })} />);
  expect(screen.getByText('PR')).toBeTruthy();
});
