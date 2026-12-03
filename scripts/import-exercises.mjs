#!/usr/bin/env node
// Builds src/db/seed/exercises.json from the free-exercise-db dataset.
// Source: https://github.com/yuhonas/free-exercise-db (Unlicense, public domain).
// Usage: node scripts/import-exercises.mjs <path to free-exercise-db exercises.json>

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../src/db/seed/exercises.json');
const TARGET_TOTAL = 230;

const SOURCE_CATEGORIES = new Set(['strength', 'powerlifting', 'olympic weightlifting', 'cardio']);
const SOURCE_LEVELS = new Set(['beginner', 'intermediate']);
const EXCLUDED_EQUIPMENT = new Set(['foam roll', 'exercise ball', 'medicine ball']);
// Dataset entries dropped because a hand-added entry covers the same movement.
const EXCLUDED_NAMES = new Set(['Weighted Pull Ups']);

const EQUIPMENT_MAP = {
  barbell: 'barbell',
  'e-z curl bar': 'barbell',
  dumbbell: 'dumbbell',
  machine: 'machine',
  cable: 'cable',
  'body only': 'bodyweight',
  kettlebells: 'kettlebell',
  bands: 'band',
};
const PREFERRED_EQUIPMENT = new Set(['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight']);
const EQUIPMENT_PREFIX = { barbell: 'Barbell', dumbbell: 'Dumbbell', cable: 'Cable', kettlebell: 'Kettlebell', machine: 'Machine' };

const MUSCLE_MAP = {
  chest: 'chest',
  lats: 'back',
  'middle back': 'back',
  'lower back': 'back',
  traps: 'back',
  shoulders: 'shoulders',
  neck: 'shoulders',
  biceps: 'biceps',
  forearms: 'biceps',
  triceps: 'triceps',
  quadriceps: 'legs',
  hamstrings: 'legs',
  calves: 'legs',
  adductors: 'legs',
  abductors: 'legs',
  glutes: 'glutes',
  abdominals: 'core',
};

const TYPES = ['weight_reps', 'bodyweight_reps', 'weighted_bodyweight', 'assisted_bodyweight', 'duration', 'distance_time'];
const MUSCLES = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'glutes', 'core', 'full body', 'cardio'];
const EQUIPMENT = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell', 'band', 'other'];

// Dataset entries renamed to canonical names. Ids are slugs of these names.
const OVERRIDES = [
  ['Barbell Bench Press - Medium Grip', 'Bench Press (Barbell)'],
  ['Barbell Incline Bench Press - Medium Grip', 'Incline Bench Press (Barbell)'],
  ['Dumbbell Bench Press', 'Bench Press (Dumbbell)'],
  ['Barbell Squat', 'Squat (Barbell)'],
  ['Barbell Deadlift', 'Deadlift (Barbell)'],
  ['Standing Military Press', 'Overhead Press (Barbell)'],
  ['Bent Over Barbell Row', 'Bent Over Row (Barbell)'],
  ['Pullups', 'Pull-up'],
  ['Chin-Up', 'Chin-up'],
  ['Dips - Triceps Version', 'Dip'],
  ['Pushups', 'Push-up'],
  ['Wide-Grip Lat Pulldown', 'Lat Pulldown (Cable)'],
  ['Plank', 'Plank'],
];

// Entries with no dataset counterpart. Each is { name, type, equipment, muscle }.
const HAND_ADDED = [
  { name: 'Weighted Pull-up', type: 'weighted_bodyweight', equipment: 'bodyweight', muscle: 'back' },
  { name: 'Weighted Dip', type: 'weighted_bodyweight', equipment: 'bodyweight', muscle: 'triceps' },
  { name: 'Weighted Chin-up', type: 'weighted_bodyweight', equipment: 'bodyweight', muscle: 'back' },
  { name: 'Weighted Push-up', type: 'weighted_bodyweight', equipment: 'bodyweight', muscle: 'chest' },
  { name: 'Assisted Pull-up (Machine)', type: 'assisted_bodyweight', equipment: 'machine', muscle: 'back' },
  { name: 'Assisted Dip (Machine)', type: 'assisted_bodyweight', equipment: 'machine', muscle: 'triceps' },
  { name: 'Assisted Chin-up (Band)', type: 'assisted_bodyweight', equipment: 'band', muscle: 'back' },
  { name: 'Assisted Pull-up (Band)', type: 'assisted_bodyweight', equipment: 'band', muscle: 'back' },
  { name: 'Assisted Dip (Band)', type: 'assisted_bodyweight', equipment: 'band', muscle: 'triceps' },
  { name: 'Assisted Chin-up (Machine)', type: 'assisted_bodyweight', equipment: 'machine', muscle: 'back' },
  { name: 'Side Plank', type: 'duration', equipment: 'bodyweight', muscle: 'core' },
  { name: 'Hollow Hold', type: 'duration', equipment: 'bodyweight', muscle: 'core' },
  { name: 'Dead Hang', type: 'duration', equipment: 'bodyweight', muscle: 'back' },
  { name: 'Wall Sit', type: 'duration', equipment: 'bodyweight', muscle: 'legs' },
  { name: 'L-Sit', type: 'duration', equipment: 'bodyweight', muscle: 'core' },
  { name: 'Ski Erg', type: 'distance_time', equipment: 'machine', muscle: 'cardio' },
  { name: 'Run', type: 'distance_time', equipment: 'other', muscle: 'cardio' },
];

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function fail(msg) {
  console.error(`import-exercises: ${msg}`);
  process.exit(1);
}

function mapEquipment(raw) {
  return EQUIPMENT_MAP[raw ?? ''] ?? 'other';
}

function mapMuscle(entry) {
  if (entry.category === 'cardio') return 'cardio';
  if (entry.category === 'olympic weightlifting') return 'full body';
  const muscle = MUSCLE_MAP[entry.primaryMuscles?.[0]];
  if (!muscle) fail(`unmapped muscle "${entry.primaryMuscles?.[0]}" on "${entry.name}"`);
  return muscle;
}

function classifyType(entry, equipment) {
  if (entry.category === 'cardio') return 'distance_time';
  if (/plank/i.test(entry.name) || /hold$/i.test(entry.name)) return 'duration';
  if (/^weighted/i.test(entry.name) && (equipment === 'bodyweight' || equipment === 'other')) return 'weighted_bodyweight';
  if (/assisted/i.test(entry.name)) return 'assisted_bodyweight';
  if (entry.equipment === 'body only') return 'bodyweight_reps';
  return 'weight_reps';
}

function cleanName(raw, equipment) {
  const name = raw.replace(/\s+/g, ' ').trim();
  const prefix = EQUIPMENT_PREFIX[equipment];
  if (prefix && name.startsWith(`${prefix} `)) return `${name.slice(prefix.length + 1)} (${prefix})`;
  return name;
}

// Groups grip variants ("Bench Press - Close Grip (Barbell)") with their base lift.
function dedupeKey(name, equipment) {
  const base = name.replace(/\s*-\s*\w+ grip.*$/i, '').replace(/\s*\([^)]*\)$/, '').toLowerCase();
  return `${base}|${equipment}`;
}

function toRow(name, type, equipment, muscle) {
  return { id: slug(name), name, type, equipment, muscle };
}

function main() {
  const datasetPath = process.argv[2];
  if (!datasetPath) fail('usage: node scripts/import-exercises.mjs <exercises.json>');
  const dataset = JSON.parse(readFileSync(datasetPath, 'utf8'));

  const byName = (name) => {
    const matches = dataset.filter((e) => e.name === name);
    if (matches.length !== 1) fail(`override source "${name}" matched ${matches.length} entries`);
    return matches[0];
  };

  const chosen = [];
  const usedSourceIds = new Set();
  const usedKeys = new Set();
  const add = (row, sourceId) => {
    const key = dedupeKey(row.name, row.equipment);
    if (usedKeys.has(key)) return false;
    usedKeys.add(key);
    chosen.push(row);
    if (sourceId) usedSourceIds.add(sourceId);
    return true;
  };

  // 1. Overrides, always included.
  for (const [source, name] of OVERRIDES) {
    const entry = byName(source);
    const equipment = mapEquipment(entry.equipment);
    add(toRow(name, classifyType(entry, equipment), equipment, mapMuscle(entry)), entry.id);
  }

  // 2. Eligible dataset entries.
  const eligible = dataset.filter((e) => {
    const equipment = e.equipment ?? 'null';
    return (
      SOURCE_CATEGORIES.has(e.category) &&
      SOURCE_LEVELS.has(e.level) &&
      !EXCLUDED_EQUIPMENT.has(equipment) &&
      !EXCLUDED_NAMES.has(e.name) &&
      !usedSourceIds.has(e.id)
    );
  });
  const toCandidate = (e) => {
    const equipment = mapEquipment(e.equipment);
    const type = classifyType(e, equipment);
    return { source: e, row: toRow(cleanName(e.name, equipment), type, equipment, mapMuscle(e)) };
  };

  // 3. Always include all cardio and all weighted, assisted and duration entries.
  const alwaysInclude = (c) =>
    c.source.category === 'cardio' || ['weighted_bodyweight', 'assisted_bodyweight', 'duration'].includes(c.row.type);
  const candidates = eligible.map(toCandidate);
  for (const c of candidates.filter(alwaysInclude)) add(c.row, c.source.id);

  // 4. Reserve a few kettlebell and band entries so every equipment type is represented.
  const limit = TARGET_TOTAL - HAND_ADDED.length;
  for (const eq of ['kettlebell', 'band']) {
    candidates
      .filter((c) => !alwaysInclude(c) && !usedSourceIds.has(c.source.id) && c.row.equipment === eq)
      .sort((a, b) => a.row.name.localeCompare(b.row.name))
      .slice(0, 6)
      .forEach((c) => add(c.row, c.source.id));
  }

  // 5. Fill the rest round-robin across muscles, preferred equipment first.
  const rest = candidates.filter((c) => !alwaysInclude(c) && !usedSourceIds.has(c.source.id));
  for (const tier of [true, false]) {
    const groups = new Map();
    for (const c of rest.filter((c) => PREFERRED_EQUIPMENT.has(c.row.equipment) === tier)) {
      if (!groups.has(c.row.muscle)) groups.set(c.row.muscle, []);
      groups.get(c.row.muscle).push(c);
    }
    const queues = [...groups.values()].map((q) => q.sort((a, b) => a.row.name.localeCompare(b.row.name)));
    for (let i = 0; queues.some((q) => i < q.length) && chosen.length < limit; i++) {
      for (const q of queues) {
        if (chosen.length >= limit) break;
        if (i < q.length) add(q[i].row, q[i].source.id);
      }
    }
  }

  // 6. Hand-added entries.
  for (const h of HAND_ADDED) {
    if (!TYPES.includes(h.type)) fail(`bad type on "${h.name}"`);
    if (!EQUIPMENT.includes(h.equipment)) fail(`bad equipment on "${h.name}"`);
    if (!MUSCLES.includes(h.muscle)) fail(`bad muscle on "${h.name}"`);
    if (!add(toRow(h.name, h.type, h.equipment, h.muscle), null)) fail(`hand-added "${h.name}" was not added (duplicate key)`);
  }

  const rows = chosen.sort((a, b) => a.name.localeCompare(b.name));

  // Hard checks: unique ids, vocabulary, and the coverage counts the app relies on.
  const ids = new Set();
  for (const r of rows) {
    if (ids.has(r.id)) fail(`duplicate id "${r.id}" (${r.name})`);
    ids.add(r.id);
    if (!TYPES.includes(r.type) || !MUSCLES.includes(r.muscle) || !EQUIPMENT.includes(r.equipment)) {
      fail(`out-of-vocabulary row "${r.name}"`);
    }
  }
  const count = (pred) => rows.filter(pred).length;
  const byType = Object.fromEntries(TYPES.map((t) => [t, count((r) => r.type === t)]));
  const checks = [
    [rows.length >= 150, `total ${rows.length} < 150`],
    [byType.bodyweight_reps >= 10, `bodyweight_reps ${byType.bodyweight_reps} < 10`],
    [byType.weighted_bodyweight + byType.assisted_bodyweight >= 10, 'weighted+assisted < 10'],
    [byType.duration >= 5, `duration ${byType.duration} < 5`],
    [byType.distance_time >= 6, `distance_time ${byType.distance_time} < 6`],
    [TYPES.every((t) => byType[t] > 0), 'a type has no entries'],
  ];
  for (const [ok, msg] of checks) if (!ok) fail(msg);

  writeFileSync(OUT, `${JSON.stringify(rows, null, 2)}\n`);

  const tally = (key) => {
    const out = {};
    for (const r of rows) out[r[key]] = (out[r[key]] ?? 0) + 1;
    return out;
  };
  console.log(`wrote ${rows.length} exercises to ${OUT}`);
  console.log('by type:', byType);
  console.log('by muscle:', tally('muscle'));
  console.log('by equipment:', tally('equipment'));
}

main();
