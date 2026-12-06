# Exercise library with animated demos

Approved by the owner on 2026-12-06 (picker option B, negative look, switch datasets).

## Why
The picker is a plain text list. The owner wants to see each exercise move: an animation in the picker and a big demo on a detail screen.

## Source
`https://github.com/hasaneyldrm/exercises-dataset` (`data/exercises.json`, 1,324 records).
- Data (names, body part, target, equipment, secondary muscles, steps) is MIT. Keep its copyright line in a credits/notice spot (settings "About" or a `NOTICE` comment in the seed file plus the import script).
- Media (`images/*.jpg`, `videos/*.gif`, 180×180) is © Gym visual. The owner uses the app privately and does not publish it. **Media is never committed to this repo**: the app loads it at runtime from `https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/<path>` and caches it on device (expo-image disk cache). Show "© Gym visual" on the detail screen.

## Approaches considered
1. Keep our 230 free-exercise-db exercises and fuzzy-match media: only 26 match by name. Rejected by the owner.
2. **Switch the library to the dataset (chosen).**
3. Paid licence / own videos: not now.

## Design
**Library**
- `scripts/import-exercises.mjs` is rewritten to read the dataset JSON and write `src/db/seed/exercises.json` (id, name, type, equipment, muscle) plus a separate bundled catalog `src/exercises/catalog.json` keyed by exercise id: `{ media: "0001-2gPfomN", target, secondary: [], steps: [] }` (English steps only). Media and steps are static catalog data, so they stay out of SQLite: no schema or sync change.
- New ids: `ds-<dataset id>` (e.g. `ds-0025`), so they never collide with the old slug ids.
- Names title-cased ("Barbell Bench Press").
- Mapping to our fields is a pure, tested function in `src/domain` (body part/target/equipment/category → `type`, `muscle`, `equipment` from our existing sets). Rules of thumb: cardio → `distance_time` (or `duration` for static holds), assisted → `assisted_bodyweight`, weighted body weight → `weighted_bodyweight`, body weight → `bodyweight_reps`, everything else → `weight_reps`; upper arms target biceps/triceps → `biceps`/`triceps`, waist → `core`, upper legs glutes → `glutes`, other legs → `legs`, etc. Equipment folds into our 8 values, rest → `other`.

**Old exercises**
- The previous 230 seed ids are listed in `src/db/seed/legacyIds.json`.
- On launch (in the seed step, idempotent): a legacy, non-custom exercise that no workout, set or routine references is hidden (soft-deleted) without being pushed by sync (respect the `updatedAt`/collectChanges rules in `src/db/seed.ts` and the sync code). Referenced ones stay unchanged, so history and PRs are intact; they show without media.
- Custom exercises are untouched.

**Picker (option B)** — `app/exercises/index.tsx`, browse and `mode=pick`
- Chrome title, glass search over all exercises, horizontal muscle filter chips (replacing the muscle tiles), 2-column grid of cards (aspect 3:4, radius 18): animated GIF filling the card, dark fade at the bottom, name in condensed caps + mono "MUSCLE · EQUIPMENT".
- Negative look: `filter: [{ invert: 1 }, { grayscale: 1 }]` (plus slight contrast/brightness) on Android and web; iOS ignores it (shows original). Hex/rgba only in `titanium.ts`.
- Pick mode: tap toggles pick, metal number badge shows order, metal bottom bar "Add N exercises". Browse mode: tap opens detail.
- In pick mode an info button on the card (or long-press) opens detail.
- No media (custom, legacy, offline before cache): plain glass card with the name.
- Lazy: only visible cards load; FlatList with `numColumns={2}`.

**Detail** — new route `app/exercises/[id].tsx`
- Large animation on a panel at the top, "© Gym visual" mono credit, chrome name, chips for muscle / secondary muscles / equipment / type, stats (last, best, times done) from existing repos, numbered steps, primary button "Add" (pick mode returns it like picking) or nothing extra in browse mode.

## Out of scope
Other languages, remapping old exercises to new ones, hosting media ourselves.
