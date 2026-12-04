# Brushed chrome + motion across the app

**Status:** approved · **Date:** 2026-12-04 · **Branch:** `feature/liquid-motion`

## Why

The previous pass (`2026-12-04-liquid-titanium-motion-design.md`) gave the app its motion language: liquid but heavy, like molten titanium. That language only reaches the tab bar, the exercise picker and a few primitives. The screens where a lifter spends the session have none: logging a set, earning a PR, the end of rest, the charts, History and Settings. The owner wants the motion carried across the whole app. While choosing from live mockups, the owner also picked a new **material**: light brushed chrome, which replaces the flat silver gloss.

All choices below were made from mockups in `.superpowers/brainstorm/20504-1796396472/content/` (local and git-ignored, but the files are on disk): `pr-moment.html` (B), `silver-button-v3.html`, `chrome-on-screen.html` (light), `rest-end.html` (C), `charts.html` (B). Open them in a browser to see the exact motion; they use the real tokens and the `LIQUID_EASE` curve.

## Goals

- **Light brushed chrome** is the material of every primary surface.
- **A PR is a moment.** Earning a record is felt and seen, without breaking the flow between sets.
- **The end of rest is visible from across the gym**, and it waits for the lifter instead of vanishing.
- Charts, History and Settings use the same motion language as the rest of the app.

## Non-goals and anti-goals

- No bounce, wobble or overshoot past the resting shape. This is still banned (`DESIGN.md` §5 and §8).
- Nothing loops or pulses. The REC dot and the launch-skeleton sheen remain the only exceptions. The GO state is static.
- No new hue. Signal red stays reserved for the dial needle, the edited field and the REC dot. The PR moment is silver and light, never red.
- No new native libraries. Use reanimated, react-native-svg and expo-image, which are already installed. No Skia.
- No screen or component tests (`AGENTS.md`). Logic goes in `src/domain` or a store and is tested there.
- **Failure even if it works:** anything that makes the lifter wait before they can log the next set. Every animation can be interrupted by the next tap.

## Approaches considered (how to build)

1. **Four phases, one Sonnet subagent each, run one after another (picked).** Order: chrome → live workout → rest timer → charts, History and Settings. Between phases, the coordinator runs the checks and looks at the result in the browser. Picked because the chrome is the riskiest new piece, and the PR moment, GO and the Settings chips all render it.
2. One Sonnet agent for everything. Cheapest to coordinate, but there's no checkpoint: if the chrome is wrong on a device, three phases are already built on it.
3. Chrome first, then three agents in parallel worktrees. Fastest, but all three edit `src/ui/liquid.ts`, `titanium.ts`, `DESIGN.md` §5 and `GlossButton`, so merging becomes the work. It also goes against "as few agents as possible" in `AGENTS.md`.

## Design

### Phase 1: the light brushed chrome material

The reference is a brushed steel sphere: a bright highlight at the top, a darker band through the middle, a bright reflection at the bottom, a dark rim, and fine horizontal grain. The chosen version is the **light** one in `silver-button-v3.html` / `chrome-on-screen.html`. Not gunmetal, not black chrome.

- **Tokens** go in `src/theme/titanium.ts` and the `Theme` type in `tokens.ts`, as a new `metal` group. Hex values live only there, which the existing test enforces. Values from the mockup:
  - Body, vertical linear gradient: `#f2f2f4` 0, `#c4c4ca` .22, `#8e8e96` .46, `#9c9ca3` .58, `#c9c9ce` .72, `#e4e4e8` .86, `#8c8c94` 1.
  - Top highlight: a radial ellipse of white at 95%, centered at 40% x / 14% y, about 60% × 32% of the box.
  - Bottom reflection: a radial ellipse of white at 95%, centered at 50% / 82%, about 55% × 30%.
  - Rim: a 1 px inner dark line (black at 45%), a soft inner top light (white at 55%) and a soft inner bottom shade (black at 35%).
  - Ink: `accentInk` (`#0c0c0e`) with a 1 px light text shadow below it (white at 55%).
- **Grain (decision):** generate it in code, with no image asset. A pure function in `src/domain` (for example `grainLines(seed, height)`) returns a deterministic list of thin horizontal lines, each with a y position and a low opacity (light and dark mixed). The component draws them as SVG `Line`s over the body. Unit-test the function: it must be deterministic per seed, keep every line inside the bounds, and keep opacities within the range.
- **Component:** `src/ui/Metal.tsx`, an absolute-fill layer like today's `Gloss`. Its parent has `overflow: 'hidden'` and its own border radius. It draws the body, both highlights, the grain and the rim with react-native-svg (`LinearGradient`, `RadialGradient`). Use `useSvgId` for gradient ids, as `Gloss` does.
- **Where it replaces `Gloss`:**
  - primary `GlossButton`
  - checked `CheckBox`
  - the active tab pill in `GlassTabBar`
  - the selected `FilterChip`, in Phase 4 (see below)

  The builder should check every other `Gloss` user and switch it too, unless it's clearly not a primary chrome surface. `Sheen` keeps sweeping over the new material exactly as before.
- **`DESIGN.md`:** describe the material in §2/§6a, replacing the gloss description, and record the light-chrome decision.

### Phase 2: live workout (`app/workout.tsx`, `SetRow`, `ExerciseBlock`)

- **Ticking a set:** the checkbox squash already exists. The row background fades to `rowDone` over 200 ms instead of snapping.
- **Adding a set:** the new row rises in squashed, the same "Appear (liquid)" motion as the pick-tray chips (`src/exercises/motion.ts`).
- **Removing a set:** the row collapses its height before it unmounts, so the rows below slide up and don't jump.
- **PR moment (variant B, `pr-moment.html`):** when a tick earns a PR:
  1. A `Sheen` sweeps across the whole set row, 420 ms.
  2. The `PR` badge rises in with the liquid appear (26 px, squashed 1.5 × 0.5 → 0.94 × 1.08 → rest, 300 ms), then a small sheen passes over the badge itself.
  3. The phone gives a **heavy** impact haptic, not the light one used for a normal set, following the user's haptics setting.
  - The badge itself keeps its accent outline. No red, no banner.
- **"Newly earned" signal (decision):** the moment plays only when a set has just been completed by the lifter **and** that completion gave it PRs. `completeSet` in `src/db/repos/workouts.ts` writes `prs` at completion. Add a pure helper in `src/domain`, `isPrMoment(before, after)`, over the ticked set read before and after the `act()` reload (see the builder-check answer 4). It returns true when the set went from not completed to completed with non-empty `prs`. Unit-test it.
  - Sets whose PRs appear from a recompute, such as editing an earlier set, show the badge without the moment.
  - Reopening a workout never replays it.
  - Unticking a set removes the badge with no animation.

### Phase 3: rest timer (`src/dial/RestDial.tsx`, `src/workout/restStore.ts`)

- **Rest starts:** the bar rises in with the liquid appear.
- **Expand and collapse:** the bar's height changes with the liquid stretch. It thins while it moves, then settles, over `LIQUID_MS`.
- **Needle glide:** the red needle moves smoothly instead of jumping once a second. Animate it on the UI thread, for example a shared angle with `useAnimatedProps` on the SVG `Line`/`Circle`. React re-renders stay at once per second at most.
- **End of rest (variant C, `rest-end.html`):** at zero:
  1. The bar fills with chrome from the bottom center (300 ms, `LIQUID_EASE`) and squashes once (1.03 × 0.9 → 0.99 × 1.03 → rest).
  2. One sheen passes over it.
  3. It shows **GO** in large display type and, below that in mono, the next set, for example `SET 3/4 · BENCH 100 KG × 5`.
  4. The phone gives a heavy haptic (the existing expiry rule, `shouldBuzzOnExpiry`, still decides).
  - The bar then **stays, static**, until the lifter taps it, ticks any set, starts a new rest, skips, or finishes or discards the workout. Dismissing it sinks the bar away: it stretches downward and fades, over 300 ms.
- **Store change (decision):** the rest gets a **done, not acknowledged** state, persisted with the rest in the `activeRest` settings row, so GO survives an app restart.
  - `hydrate` no longer clears a rest that ended. It keeps it as done.
  - `expire` marks the rest done and does not clear it.
  - A new `acknowledge(db)` clears it.
  - `start`, `skip` and workout finish/discard clear it as today.
  - The notification behavior is unchanged.
  - **Coordinator's call:** a done rest older than **15 minutes** at hydrate time is cleared, so a stale GO never greets the lifter the next day.
  - Cover all of these in `src/workout/restStore.test.ts`.
- The next-set text comes from the existing `nextLabel` and `NextCard` data.

### Phase 4: charts, History, Settings

- **Charts (variant B, `charts.html`):**
  - **`BarChart`:** bars rise from the baseline, scaleY 0 → 1 with the transform origin at the baseline, 300 ms each, staggered 25 ms left to right.
  - **`LineChart`:** the line draws left to right by animating `strokeDashoffset` over 300 ms. The dots fade in as the line reaches them, and the newest point (larger, with a glow ring) scales in at the end.
  - Path-length math, if the builder needs it, goes in `lineChartLayout.ts` with tests.
  - **Coordinator's call:** the animation plays each time the screen gains focus (`useFocusEffect` from expo-router). It doesn't replay on scroll, or when data changes while the screen is focused.
- **History list:** on the tab's first focus in an app session, the first 8 visible rows rise in with the liquid appear, staggered 30 ms. Rows that scroll into view later appear plainly. Put the "first focus this session" rule in a tiny tested helper, not inline in the screen.
- **Settings choice chips** (units, plate step, haptics; `FilterChip` groups): in each group, the selected fill **slides** to the new chip using `stretchFrame` (`src/domain/liquid.ts`), the same motion as the tab pill. It renders the chrome `Metal`, and a sheen passes once per change. This probably needs a small group wrapper that measures the chips. The builder decides the shape of that API.
- **Settings default-rest dial:** it opens and closes with a liquid height expansion instead of mounting and unmounting abruptly.

### `DESIGN.md` §5 updates

Add every new motion to the table (row tick, set appear and collapse, PR moment, rest appear, expand, needle glide, GO, chart grow and draw, list stagger, chip slide). Name the deliberate exceptions to "300 ms or less":

- **GO** stays static until it's acknowledged. It's a state, not an animation.
- **Staggers** (chart bars, History rows) can take up to about 500 ms in total, while each item moves for 300 ms or less.

Update the haptics line: a **heavy** impact marks a PR and the end of rest.

## Answers to the builder check (coordinator's calls unless noted)

1. **Where GO shows:** only on the existing `RestBar` in `app/workout.tsx`, which is the only place the bar is mounted. There's no new placement on the tabs. A done rest that is restored after a restart shows GO when the lifter opens the workout. If no workout is active, `hydrate` clears any rest, done or running.
2. **Restored GO is quiet:** a rest that is already done at hydrate time shows GO **statically**, with no pour animation and no haptic. The notification was the alert. `shouldBuzzOnExpiry` keeps its current role: it decides the haptic only at the live moment the countdown hits zero (within its window), never on hydrate.
3. **Ticking a set during GO:** the transition happens at once and never waits. GO sinks away (300 ms) while the new rest's bar rises in at the same time. They overlap; neither waits for the other. A tick that doesn't start a rest just sinks GO.
4. **What triggers the PR moment:** only the set the lifter just ticked. In `completeSetFlow` (`app/workout.tsx`), read that set before the `act()` call and again after the reload. A pure helper, `isPrMoment(before, after)`, returns true when the set went from not completed to completed with non-empty `prs`. The repo API doesn't change. Recomputed PRs on other sets, whether gained or lost, only update their badges.
5. **Metal cost:** surfaces under about 32 px tall (the checkbox) draw body, highlights and rim, but **no grain**. Larger surfaces draw the grain. No other budget applies. If the workout list stutters on web with many checked boxes, report it and don't work around it silently.
6. **Thinning is visual only:** the stretch and thin is a transform (`scaleY`), as in the tab pill. Height changes that move the content below (the rest bar expanding, the Settings dial, set collapse) animate the layout height separately with `LIQUID_EASE`.
7. **When charts replay:** they replay on switching to the tab or opening the screen. Returning with Back from a pushed screen (for example exercise detail → Progress) does **not** replay. If the router can't tell these apart cleanly, play once per mount.
8. **The 15-minute cutoff** is measured from the rest's **end time** (`endsAt`).

## Left to the builder

- How `Metal` layers its SVG, and how many grain lines to draw (aim for the look of the mockup at button size, without visible banding).
- How to animate height for collapse and expand (reanimated layout animations or measured heights).
- The shape of the chip-group API in Settings.
- Text contrast on chrome for small labels. Keep `accentInk`, and adjust the shadow if it looks muddy.

## Checks (every phase)

- `npx jest`, `npx tsc --noEmit`, `npx expo lint` (run it twice if `eslint.config.js` gets regenerated).
- The coordinator checks by eye in the browser (`npx expo start --web`) after each phase, against the mockup it came from.
- Commit per phase on `feature/liquid-motion`.
