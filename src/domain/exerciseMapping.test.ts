import { mapEquipment, mapExercise, mapMuscle, mapType, titleCase } from './exerciseMapping';

const rec = (name: string, equipment: string, target: string, body_part = 'chest') => ({ name, equipment, target, body_part });

describe('titleCase', () => {
  test('capitalises words, hyphen and slash parts, and parentheses', () => {
    expect(titleCase('barbell bench press')).toBe('Barbell Bench Press');
    expect(titleCase('3/4 sit-up')).toBe('3/4 Sit-Up');
    expect(titleCase('  chest dip (on  cage) ')).toBe('Chest Dip (On Cage)');
  });
});

describe('mapMuscle', () => {
  test.each([
    ['pectorals', 'chest'],
    ['serratus anterior', 'chest'],
    ['lats', 'back'],
    ['upper back', 'back'],
    ['spine', 'back'],
    ['traps', 'back'],
    ['delts', 'shoulders'],
    ['biceps', 'biceps'],
    ['forearms', 'biceps'],
    ['triceps', 'triceps'],
    ['quads', 'legs'],
    ['calves', 'legs'],
    ['glutes', 'glutes'],
    ['abs', 'core'],
    ['cardiovascular system', 'cardio'],
  ])('target %s -> %s', (target, muscle) => {
    expect(mapMuscle(rec('x', 'barbell', target))).toBe(muscle);
  });

  test('unknown target falls back to the body part, then full body', () => {
    expect(mapMuscle({ name: 'x', target: 'mystery', body_part: 'waist' })).toBe('core');
    expect(mapMuscle({ name: 'x', target: 'mystery', body_part: 'neck' })).toBe('shoulders');
    expect(mapMuscle({ name: 'x', target: 'mystery', body_part: 'elsewhere' })).toBe('full body');
    expect(mapMuscle({ name: 'x' })).toBe('full body');
  });
});

describe('mapEquipment', () => {
  test.each([
    ['body weight', 'bodyweight'],
    ['weighted', 'bodyweight'],
    ['olympic barbell', 'barbell'],
    ['ez barbell', 'barbell'],
    ['dumbbell', 'dumbbell'],
    ['rope', 'cable'],
    ['smith machine', 'machine'],
    ['leverage machine', 'machine'],
    ['assisted', 'machine'],
    ['kettlebell', 'kettlebell'],
    ['resistance band', 'band'],
    ['stability ball', 'other'],
    ['tire', 'other'],
  ])('%s -> %s', (raw, out) => expect(mapEquipment(raw)).toBe(out));
  test('missing equipment is other', () => expect(mapEquipment(undefined)).toBe('other'));
});

describe('mapType', () => {
  test('holds and stretches are durations, even when assisted or weighted', () => {
    expect(mapType(rec('front plank with twist', 'body weight', 'abs'))).toBe('duration');
    expect(mapType(rec('weighted front plank', 'weighted', 'abs'))).toBe('duration');
    expect(mapType(rec('assisted lying calves stretch', 'assisted', 'calves'))).toBe('duration');
    expect(mapType(rec('l-sit on floor', 'body weight', 'abs'))).toBe('duration');
  });
  test('cardio is distance_time', () => {
    expect(mapType({ name: 'run', equipment: 'body weight', target: 'cardiovascular system', body_part: 'cardio' })).toBe('distance_time');
    expect(mapType({ name: 'walking on incline treadmill', equipment: 'leverage machine', body_part: 'cardio' })).toBe('distance_time');
  });
  test('assisted by equipment or by an assisted pull-up/chin-up/dip name', () => {
    expect(mapType(rec('assisted sit-up', 'assisted', 'abs'))).toBe('assisted_bodyweight');
    expect(mapType(rec('assisted pull-up', 'leverage machine', 'lats'))).toBe('assisted_bodyweight');
    expect(mapType(rec('band assisted pull-up', 'band', 'lats'))).toBe('assisted_bodyweight');
    expect(mapType(rec('assisted chest dip (kneeling)', 'leverage machine', 'pectorals'))).toBe('assisted_bodyweight');
    expect(mapType(rec('cable assisted inverse leg curl', 'cable', 'hamstrings'))).toBe('weight_reps');
  });
  test('weighted equipment is weighted_bodyweight', () => {
    expect(mapType(rec('weighted pull-up', 'weighted', 'lats'))).toBe('weighted_bodyweight');
  });
  test('body weight and rollers are bodyweight_reps', () => {
    expect(mapType(rec('pull-up', 'body weight', 'lats'))).toBe('bodyweight_reps');
    expect(mapType(rec('wheel rollout', 'wheel roller', 'abs'))).toBe('bodyweight_reps');
    expect(mapType(rec('roller body saw', 'roller', 'abs'))).toBe('bodyweight_reps');
  });
  test('everything else is weight_reps', () => {
    expect(mapType(rec('barbell bench press', 'barbell', 'pectorals'))).toBe('weight_reps');
    expect(mapType(rec('band bench press', 'band', 'pectorals'))).toBe('weight_reps');
  });
});

describe('mapExercise', () => {
  test('well-known exercises', () => {
    expect(mapExercise(rec('barbell bench press', 'barbell', 'pectorals'))).toEqual({
      name: 'Barbell Bench Press',
      type: 'weight_reps',
      muscle: 'chest',
      equipment: 'barbell',
    });
    expect(mapExercise(rec('pull-up', 'body weight', 'lats', 'back'))).toMatchObject({ type: 'bodyweight_reps', muscle: 'back' });
    expect(mapExercise(rec('front plank', 'body weight', 'abs', 'waist'))).toMatchObject({ type: 'duration', muscle: 'core' });
  });
});
