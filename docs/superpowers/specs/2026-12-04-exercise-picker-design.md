# Exercise picker redesign: muscle tiles + draggable pick tray

> **Status (2026-12-09):** partly superseded by `2026-12-06-exercise-library-media-design.md`. The muscle tiles, the Recent section and the `LAST:[..]` rows were replaced by muscle chips and a 2-column GIF card grid. The pick tray and pick order still apply.

Date: 2026-12-04. Screen: `app/exercises/index.tsx` (library and `mode=pick`). Visual rules: `DESIGN.md`.
Approved mockup: `.superpowers/brainstorm/7234-1796386747/content/picker-b-tray.html` (open it in a browser to see the interaction).

## Why

The picker looked unfinished: a plain A–Z list under two rows of filter chips, with no sense of what you usually do and no visible pick order. Picking order is the order exercises land in the workout or routine, so it needs to be seen and fixable.

## Goals

- Browse by muscle: the screen opens on big glass muscle tiles.
- Picks collect in a numbered **tray** showing the order they will be added. You can remove a pick and **drag to reorder**.
- It should feel like Titanium, with the motion from `DESIGN.md` §5: damped, quick, no bounce.

**Non-goals:** changing the new-exercise form; changing how callers consume picks (`usePickStore`, `setPick(target, ids)`, ids in tray order); auto-scrolling the tray while dragging.

**Anti-goals:** a third-party drag/list library (project rule: only fully supported libraries; use `react-native-gesture-handler` + `react-native-reanimated`, already installed); any red outside the three allowed uses; bouncy springs.

## Approaches considered

1. **Muscle tiles + tray, custom drag with gesture-handler and reanimated (chosen).** No new dependencies. Works on web and native.
2. A drag library (e.g. react-native-draggable-flatlist or reorderable-list). Less code, but it adds a third-party dependency (project rule) and is built for vertical lists, not a horizontal chip tray.
3. Arrow buttons to move picks left and right, no drag. Simplest and accessible, but the owner asked for dragging. Kept only as screen-reader actions on each chip.

The owner picked direction B (muscle tiles) plus the tray from direction C, and asked for dragging.

## The screen

### Top level (no muscle chosen, empty search)
- **Header row:** `← BACK` ghost pill (leaves the screen) on the left; `+ NEW` ghost pill (opens `/exercises/new`) on the right. `+ NEW` is now shown in pick mode too.
- **Title:** ChromeText `PICK EXERCISES` (pick mode) or `EXERCISES` (library mode).
- **Search box:** glass with a search icon. Placeholder `Search N exercises`, where N is the real total.
- **Tile grid:** 2 columns, one glass tile per value in `MUSCLES`, in that order.
  - Each tile shows the muscle name (Barlow 700, 20px, uppercase) and `N EXERCISES` (mono, 9–10px, dim), where N is the real count from the DB.
  - The top-right corner shows a `→` mark. In pick mode, when that muscle has picks, it shows a small silver gloss badge with the pick count instead.
- **Recent section:** below the grid, a `RECENT` mono section label, then up to 5 most recently done exercises as rows, most recent first. Source: finished workouts, like `exercisesDone` in `src/db/repos/progress.ts`. Hide the section when there are none.

### Inside a muscle
- Tapping a tile opens the muscle view in-screen. It is state on the same route, not a new route.
- The header's left pill becomes `← MUSCLES` and returns to the tiles.
- On Android, hardware back also returns to the tiles when a muscle is open (`BackHandler`, or `useFocusEffect` + BackHandler).
- **Title:** the muscle name in ChromeText.
- **Search placeholder:** `Search <muscle>`. Search narrows within the muscle.
- **Equipment chips:** `ANY` plus only the equipment present in that muscle (`FilterChip`).
- **List:** that muscle's exercises A–Z.

### Search from the top level
Typing at the top level hides the tiles and shows `RESULTS:[n]` plus matching rows across all muscles. If nothing matches: `No match. Tap + NEW to create it.` Clearing search shows the tiles again.

### Exercise row (`ExerciseRow`)
- **Layout:** checkbox (pick mode only) · name (Inter 13–14, medium) · on the line below, mono `MUSCLE · EQUIPMENT` (dim).
- **Right side:** when the exercise has been done before, `LAST:[80 × 8]`, the best or last set of the most recent finished session in the user's unit.
  - Use an existing helper if one fits (`previousSessionSets` / `formatPrev`).
  - Keep it cheap: one query for the visible list, not one per row. If that is awkward, skip LAST on non-recent rows.
- **Selected:**
  - row fill `color.rowDone` and border `color.lineStrong`, radius 10;
  - the checkbox shows the pick's **position number** (1, 2, 3…) on the silver gloss instead of ✓. `CheckBox` can get an optional `label` prop for this.
- **Library mode:** rows are not selectable, as today.
- **testIDs:** keep `exercise-row-<id>`, `exercises-search`, `exercises-confirm`, `exercises-new`, `exercises-back`, `equipment-chip-<e>`. Tiles: `muscle-tile-<m>`.

### Pick tray and add bar (pick mode only)
- **Placement:** a glass bar (fill `color.sheet`, radius `lg`) floats at the bottom, above the safe area.
- **Entrance:** hidden with no picks; it slides up when the first pick is made, using `withSpring`, damping about 18, stiffness about 220.
- **Contents:**
  - The **tray**: a horizontal row of glass pill chips, one per pick. Each chip shows a silver number badge (its position), the short name (parenthesised equipment dropped), and a dim `✕`.
  - Under the tray, a row with dim mono `ORDER = TAP ORDER` on the left and the primary `GlossButton` `ADD N` on the right. `ADD N` calls `setPick(target, ids)` then `router.back()`, as today.
- **Tap a chip:** removes the pick.
- **Drag to reorder:**
  - Long-press a chip (about 200 ms) to lift it: scale 1.06 and the gloss border.
  - Drag it horizontally; the other chips slide aside with a spring to open its slot.
  - Release to drop it into the slot and renumber everything.
  - Implement with `Gesture.Pan().activateAfterLongPress(200)` composed with `Gesture.Tap()` (`Gesture.Exclusive`), shared values for x offset, and measured chip widths via `onLayout`.
  - The tray `ScrollView` must still scroll horizontally when not dragging.
- **Haptics,** when the user's haptics setting is on: a selection tick on lift and on each slot change, and a light impact on drop. Every haptic call ends with `.catch(() => undefined)`.
- **Screen-reader access:** each chip gets `accessibilityActions` for `Move left`, `Move right` and `Remove`. (No screen tests: see AGENTS.md.)
- **Pure logic:** put reorder and position math in `src/domain/pickOrder.ts`, unit-tested, with no React:
  - `move(ids, from, to)`;
  - a function that maps a drag offset and the chip widths to a target index.
- **Scroll padding:** the list gets bottom padding so its last row clears the floating bar.

## Motion summary (`DESIGN.md` §5)

| Element | Motion |
|---|---|
| Tiles and rows on entry | `FadeIn` about 180 ms, staggered about 20–25 ms per item, capped so long lists don't wait |
| Muscle view | Slides in from the right, about 16 px plus fade (`SlideInRight`/custom `entering`, ~250 ms) |
| Checkbox | Quick scale-up from 0.7 to 1 on select, no overshoot |
| Tray chips | `entering` rises in; `exiting` fades out; reorders spring with `LinearTransition` |
| Add bar | Springs in and out; the count changes without layout jumps |
| Press feedback | Rows about 0.98, tiles about 0.97, chips about 0.96 |

All animation runs on the UI thread with reanimated. Nothing loops.

## Left to the builder

- Component split. Suggested: `src/exercises/MuscleTile.tsx`, `ExerciseRow.tsx`, `PickTray.tsx`, plus repo helpers for counts per muscle and recent exercises in `src/db/repos/exercises.ts` or `progress.ts`, with tests.
- Exact sizes, within `DESIGN.md` §4 (4pt scale, panel padding 12).
- Whether the tile grid scrolls with the list (one scroll view) or sits above it. One scroll is preferred.
