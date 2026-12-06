#!/usr/bin/env node
// Builds src/db/seed/exercises.json and src/exercises/catalog.json from the exercises-dataset.
//
// NOTICE: Data source https://github.com/hasaneyldrm/exercises-dataset, MIT licence,
// Copyright (c) 2026 Hasan Emir Yıldırım. The exercise images and GIFs are (c) Gym visual
// (https://gymvisual.com/) and are never committed here; the app loads them at runtime.
//
// Usage: node --experimental-strip-types scripts/import-exercises.mjs [path to exercises.json]
// Without a path the dataset is downloaded from GitHub.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mapExercise } from '../src/domain/exerciseMapping.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SEED_OUT = resolve(ROOT, 'src/db/seed/exercises.json');
const CATALOG_OUT = resolve(ROOT, 'src/exercises/catalog.json');
const URL = 'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/data/exercises.json';

const TYPES = ['weight_reps', 'bodyweight_reps', 'weighted_bodyweight', 'assisted_bodyweight', 'duration', 'distance_time'];
const MUSCLES = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'glutes', 'core', 'full body', 'cardio'];
const EQUIPMENT = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell', 'band', 'other'];

function fail(msg) {
  console.error(`import-exercises: ${msg}`);
  process.exit(1);
}

async function load() {
  const path = process.argv[2];
  if (path) return JSON.parse(readFileSync(path, 'utf8'));
  const res = await fetch(URL);
  if (!res.ok) fail(`download failed: ${res.status}`);
  return res.json();
}

const dataset = await load();
const seed = [];
const catalog = {};
const ids = new Set();
for (const rec of dataset) {
  const id = `ds-${rec.id}`;
  if (ids.has(id)) fail(`duplicate id ${id}`);
  ids.add(id);
  const m = mapExercise(rec);
  if (!TYPES.includes(m.type) || !MUSCLES.includes(m.muscle) || !EQUIPMENT.includes(m.equipment)) fail(`bad mapping for ${id}`);
  seed.push({ id, name: m.name, type: m.type, equipment: m.equipment, muscle: m.muscle });
  // "images/0001-2gPfomN.jpg" -> "0001-2gPfomN"
  const media = String(rec.image ?? '').replace(/^images\//, '').replace(/\.jpg$/, '');
  catalog[id] = {
    media,
    target: rec.target ?? '',
    secondary: rec.secondary_muscles ?? [],
    steps: rec.instruction_steps?.en ?? [],
  };
}
seed.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

writeFileSync(SEED_OUT, `${JSON.stringify(seed, null, 2)}\n`);
writeFileSync(CATALOG_OUT, `${JSON.stringify(catalog)}\n`);

const tally = (key) => {
  const out = {};
  for (const r of seed) out[r[key]] = (out[r[key]] ?? 0) + 1;
  return out;
};
console.log(`wrote ${seed.length} exercises`);
console.log('by type:', tally('type'));
console.log('by muscle:', tally('muscle'));
console.log('by equipment:', tally('equipment'));
