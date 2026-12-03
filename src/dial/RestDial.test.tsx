import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { RestDial, formatClock } from './RestDial';

describe('RestDial', () => {
  test('shows the label, the next-set card and the remaining time', async () => {
    await render(
      <GestureHandlerRootView style={{ flex: 1 }}>
        <RestDial
          remainingSec={84}
          totalSec={120}
          onAdjust={jest.fn()}
          onSkip={jest.fn()}
          next={{ ordinal: 3, total: 4, title: 'Bench Press · 82.5 kg × 8' }}
        />
      </GestureHandlerRootView>,
    );
    expect(screen.getByText('REST:[ON]')).toBeTruthy();
    expect(screen.getByText('NEXT:[SET 3 / 4]')).toBeTruthy();
    expect(screen.getByText('BENCH PRESS · 82.5 KG × 8')).toBeTruthy();
  });

  test('the -15S and +15S controls report a 15 second change', async () => {
    const onAdjust = jest.fn();
    await render(
      <GestureHandlerRootView style={{ flex: 1 }}>
        <RestDial remainingSec={84} totalSec={120} onAdjust={onAdjust} onSkip={jest.fn()} />
      </GestureHandlerRootView>,
    );
    await fireEvent.press(screen.getByTestId('rest-plus'));
    await fireEvent.press(screen.getByTestId('rest-minus'));
    expect(onAdjust.mock.calls).toEqual([[15], [-15]]);
  });

  test('skip calls onSkip', async () => {
    const onSkip = jest.fn();
    await render(
      <GestureHandlerRootView style={{ flex: 1 }}>
        <RestDial remainingSec={84} totalSec={120} onAdjust={jest.fn()} onSkip={onSkip} />
      </GestureHandlerRootView>,
    );
    await fireEvent.press(screen.getByTestId('rest-skip'));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  test('formatClock gives m:ss and rounds partial seconds up', () => {
    expect(formatClock(84)).toBe('1:24');
    expect(formatClock(83.2)).toBe('1:24');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-3)).toBe('0:00');
  });
});
