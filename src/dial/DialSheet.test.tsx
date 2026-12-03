import { fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { dialScale } from '../domain/dialScale';
import { toKg } from '../domain/units';
import type { SetValues } from '../domain/types';
import { Dial } from './Dial';
import { DialSheet } from './DialSheet';

const set: SetValues = { kg: 80, reps: 8, rpe: null, durationSec: null, distanceM: null };

function sheetProps(overrides: Partial<React.ComponentProps<typeof DialSheet>> = {}) {
  return {
    visible: true,
    exerciseType: 'weight_reps' as const,
    unit: 'kg' as const,
    initialField: 'kg' as const,
    set,
    prev: null,
    onChange: jest.fn(),
    onNext: jest.fn(),
    onLog: jest.fn(),
    onClose: jest.fn(),
    ...overrides,
  };
}

/** Opens the keyboard fallback, types the value and submits. */
async function typeIntoReadout(text: string) {
  await fireEvent.press(screen.getByTestId('dial-readout'));
  await fireEvent.changeText(screen.getByTestId('dial-input'), text);
  await fireEvent(screen.getByTestId('dial-input'), 'submitEditing');
}

test('tabs follow exercise type', async () => {
  await render(<DialSheet {...sheetProps({ exerciseType: 'assisted_bodyweight' })} />);
  expect(screen.getByText('[−KG]')).toBeTruthy();
  expect(screen.getByText('REPS')).toBeTruthy();
});

test('keyboard fallback sets exact value', async () => {
  const p = sheetProps();
  await render(<DialSheet {...p} />);
  await typeIntoReadout('83.75');
  expect(p.onChange).toHaveBeenCalledWith({ kg: 83.75 });
});

test('accessibility increment adds one step', async () => {
  const onChange = jest.fn();
  await render(
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Dial value={82.5} scale={dialScale('kg', 'kg')} onChange={onChange} haptics={false} testID="dial" />
    </GestureHandlerRootView>,
  );
  await fireEvent(screen.getByTestId('dial'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  expect(onChange).toHaveBeenCalledWith(83);
});

test('lb display converts back to kg', async () => {
  const p = sheetProps({ unit: 'lb' });
  await render(<DialSheet {...p} />);
  await typeIntoReadout('225');
  expect(p.onChange).toHaveBeenCalledWith({ kg: toKg(225, 'lb') });
});

test('distance is entered in km on kg units and stored in meters', async () => {
  const p = sheetProps({ exerciseType: 'distance_time', initialField: 'distanceM', set: { ...set, distanceM: 4000 } });
  await render(<DialSheet {...p} />);
  await typeIntoReadout('5');
  expect(p.onChange).toHaveBeenCalledWith({ distanceM: 5000 });
});

test('TIME accepts m:ss as well as seconds', async () => {
  const p = sheetProps({ exerciseType: 'duration', initialField: 'durationSec', set: { ...set, durationSec: 60 } });
  await render(<DialSheet {...p} />);
  await typeIntoReadout('1:30');
  expect(p.onChange).toHaveBeenCalledWith({ durationSec: 90 });
});

test('meta row shows prev, step and the delta on the active field', async () => {
  await render(<DialSheet {...sheetProps({ prev: { ...set, kg: 77.5 } })} />);
  expect(screen.getByText('PREV:[77.5 × 8]')).toBeTruthy();
  expect(screen.getByText('STEP:[0.5]')).toBeTruthy();
  expect(screen.getByText('+2.5')).toBeTruthy();
});

test('the delta is hidden when there is no prev value', async () => {
  await render(<DialSheet {...sheetProps({ prev: null })} />);
  expect(screen.queryByText(/^[+-]\d/)).toBeNull();
});

test('action buttons: next tab label, LOG SET, and DONE on the last tab', async () => {
  const p = sheetProps();
  await render(<DialSheet {...p} />);
  expect(screen.getByText('REPS →')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('sheet-log'));
  expect(p.onLog).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByTestId('sheet-next'));
  expect(p.onNext).toHaveBeenCalledTimes(1);
});

test('DONE on the last tab calls onClose', async () => {
  const p = sheetProps({ initialField: 'rpe' });
  await render(<DialSheet {...p} />);
  expect(screen.getByText('DONE')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('sheet-next'));
  expect(p.onClose).toHaveBeenCalledTimes(1);
  expect(p.onNext).not.toHaveBeenCalled();
});
