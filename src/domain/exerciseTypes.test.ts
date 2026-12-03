import { TYPE_CONFIG } from './exerciseTypes';

describe('exercise type config', () => {
  test('assisted tabs', () => expect(TYPE_CONFIG.assisted_bodyweight.tabLabels.kg).toBe('−KG'));
  test('duration has TIME tab only', () => expect(TYPE_CONFIG.duration.dialTabs).toEqual(['durationSec']));
  test('duration tab label', () => expect(TYPE_CONFIG.duration.tabLabels.durationSec).toBe('TIME'));
  test('weight_reps tabs', () => {
    expect(TYPE_CONFIG.weight_reps.dialTabs).toEqual(['kg', 'reps', 'rpe']);
    expect(TYPE_CONFIG.weight_reps.tabLabels).toEqual({ kg: 'KG', reps: 'REPS', rpe: 'RPE' });
  });
  test('bodyweight tabs', () => expect(TYPE_CONFIG.bodyweight_reps.dialTabs).toEqual(['reps', 'rpe']));
  test('weighted bodyweight kg label', () => expect(TYPE_CONFIG.weighted_bodyweight.tabLabels.kg).toBe('+KG'));
  test('distance_time', () => {
    expect(TYPE_CONFIG.distance_time.fields).toEqual(['distanceM', 'durationSec']);
    expect(TYPE_CONFIG.distance_time.dialTabs).toEqual(['distanceM', 'durationSec']);
    expect(TYPE_CONFIG.distance_time.tabLabels).toEqual({ distanceM: 'DIST', durationSec: 'TIME' });
  });
  test('hasVolume only for weight_reps and weighted_bodyweight', () => {
    expect(TYPE_CONFIG.weight_reps.hasVolume).toBe(true);
    expect(TYPE_CONFIG.weighted_bodyweight.hasVolume).toBe(true);
    expect(TYPE_CONFIG.bodyweight_reps.hasVolume).toBe(false);
    expect(TYPE_CONFIG.assisted_bodyweight.hasVolume).toBe(false);
    expect(TYPE_CONFIG.duration.hasVolume).toBe(false);
    expect(TYPE_CONFIG.distance_time.hasVolume).toBe(false);
  });
});
