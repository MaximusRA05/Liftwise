// Static exercise details (media id, target muscle, secondary muscles, steps) keyed by exercise id.
// Built by scripts/import-exercises.mjs from https://github.com/hasaneyldrm/exercises-dataset
// (MIT, Copyright (c) 2026 Hasan Emir Yıldırım). The GIFs and images are (c) Gym visual (https://gymvisual.com/):
// they are never committed, only loaded from the dataset's GitHub raw URL at runtime and cached by expo-image.
import catalogJson from './catalog.json';

interface CatalogEntry {
  media: string;
  target: string;
  secondary: string[];
  steps: string[];
}

const CATALOG = catalogJson as Record<string, CatalogEntry>;

const MEDIA_BASE = 'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/';

export const MEDIA_CREDIT = '© Gym visual';
export const MEDIA_CREDIT_URL = 'https://gymvisual.com/';
export const DATASET_CREDIT = 'Exercise data: exercises-dataset by Hasan Emir Yıldırım (MIT).';

export interface ExerciseMedia {
  /** Animated demo. */
  gif: string;
  /** Still frame, cheaper to show while the GIF loads. */
  image: string;
}

/** Remote media for an exercise, or null for custom and legacy exercises. */
export function mediaFor(id: string): ExerciseMedia | null {
  const entry = CATALOG[id];
  if (!entry?.media) return null;
  return { gif: `${MEDIA_BASE}videos/${entry.media}.gif`, image: `${MEDIA_BASE}images/${entry.media}.jpg` };
}

export function stepsFor(id: string): string[] {
  return CATALOG[id]?.steps ?? [];
}

/** The muscle the dataset names as the main target (for example "pectorals"), or null. */
export function targetFor(id: string): string | null {
  return CATALOG[id]?.target || null;
}

export function secondaryFor(id: string): string[] {
  return CATALOG[id]?.secondary ?? [];
}
