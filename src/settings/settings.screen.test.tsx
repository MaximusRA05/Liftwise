import { render, screen } from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import SettingsScreen from '../../app/(tabs)/settings';
import { DbProvider } from '../db/DbProvider';
import type { Db } from '../db/client';
import { seedExercises } from '../db/seed';
import { createTestDb } from '../db/testDb';
import { useWorkout } from '../workout/store';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const NOTE = 'The workout in progress is not included until you finish it.';

async function renderSettings(db: Db) {
  return await render(
    <DbProvider db={db}>
      <SafeAreaProvider initialMetrics={metrics}>
        <SettingsScreen />
      </SafeAreaProvider>
    </DbProvider>,
  );
}

beforeEach(() => {
  useWorkout.setState({ workout: null, focus: null });
});

describe('settings backup note', () => {
  test('shows no note next to export when no workout is in progress', async () => {
    const db = createTestDb();
    seedExercises(db);
    await renderSettings(db);
    expect(screen.getByTestId('export-backup')).toBeTruthy();
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  test('shows the note while a workout is in progress', async () => {
    const db = createTestDb();
    seedExercises(db);
    useWorkout.getState().start(db, { name: 'Legs' });
    await renderSettings(db);
    expect(screen.getByText(NOTE)).toBeTruthy();
  });
});
