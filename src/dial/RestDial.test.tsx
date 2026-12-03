import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RestBar, RestDial, formatClock } from './RestDial';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined),
  selectionAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

beforeEach(() => jest.clearAllMocks());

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

function bar(overrides: Partial<React.ComponentProps<typeof RestBar>> = {}) {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <RestBar
        remainingSec={0}
        totalSec={120}
        endsAt={1000}
        now={1500}
        haptics
        onAdjust={jest.fn()}
        onSkip={jest.fn()}
        onExpire={jest.fn()}
        {...overrides}
      />
    </SafeAreaProvider>
  );
}

describe('RestBar expiry', () => {
  test('buzzes once when the expiry is seen within 2 s of its end', async () => {
    const onExpire = jest.fn();
    await render(bar({ onExpire }));
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Heavy);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  test('clears silently when the expiry is first seen a minute late (backgrounded)', async () => {
    const onExpire = jest.fn();
    await render(bar({ now: 61_000, onExpire }));
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  test('stays silent when haptics is off, but still clears', async () => {
    const onExpire = jest.fn();
    await render(bar({ haptics: false, onExpire }));
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  test('reports its rendered height on layout', async () => {
    const onHeightChange = jest.fn();
    await render(bar({ remainingSec: 84, onHeightChange }));
    fireEvent(screen.getByTestId('rest-bar'), 'layout', { nativeEvent: { layout: { height: 240 } } });
    expect(onHeightChange).toHaveBeenCalledWith(240);
  });
});
