# Liftwise — Design Spec

**Date:** 2026-12-03
**Status:** Approved 2026-12-03
**Mockups:** `C:\projects\Liftwise\.superpowers\brainstorm\1561-1796294660\content\` (`titanium-dial.html` is the chosen direction)

---

## 1. What and why

Liftwise is a mobile workout logger in the spirit of Hevy: plan routines, log sets live in the gym, watch strength go up. It is the sister app to **Bitewise** (AI nutrition logging) and shares its "-wise" brand, but it is its **own product with its own database**. The two apps talk only through an API.

The app comes first (phone). There is no web version in this phase.

**What makes it different:** a distinctive, adult visual identity ("Titanium") and a tactile **radial dial** for entering weight, reps and rest time, instead of the usual number keyboard.

## 2. Goals, non-goals, anti-goals

**Goals (v1)**
- Logging a set mid-workout takes a couple of taps and is readable at a glance between sets.
- Works fully without internet. Gyms often have bad signal.
- Looks and feels distinctive: Titanium style plus the radial dial.
- Built so more themes (e.g. Glass, Y2K, Bold Sport) can be added later without rewriting screens.

**Non-goals (v1, maybe later)**
- Social feed, following, likes, comments.
- ~~AI coaching or AI-generated programs.~~ Now in scope: see `docs/superpowers/plans/2026-12-06-ai-coach.md` (Ask, Plan and Coach modes; signed-in and online only, logging never waits on it).
- Nutrition sync with Bitewise (the API contract is sketched in §8, but not built in v1).
- Web app.
- Multiple user-selectable themes (the architecture supports them, but only Titanium ships).
- Apple Watch / Wear OS, Health Connect / Apple Health.

**Anti-goals (would make it a failure even if it "works")**
- Logging a set is slower than in Hevy.
- Losing a workout because the app was killed or had no signal.
- The look turns gimmicky or rainbow-colored. It must stay restrained and adult.
- Liftwise and Bitewise become tightly coupled: a shared database, shared code that forces lockstep releases, or one app breaking when the other is down.

## 3. Constraints

- **Separate project:** its own folder (`C:\projects\Liftwise`), its own git repo, its own database. No imports from the Bitewise codebase.
- **Platforms:** Android first, with iOS kept working. Bitewise's mobile app is Android-first, and the developer already knows that toolchain.
- **Offline-first:** every write goes to on-device storage first.
- **Units:** kg and lb, switchable in settings (stored internally in kg).

## 4. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | **Local-first app** (on-device database), with its own Liftwise backend for account and sync added in a later phase | Instant and offline-proof logging. Sync is extra work, but it is deferred. | **Chosen** |
| B | Online-only, writing straight to a server | Simpler, but slow or failed logging on bad gym signal, which is the worst place for it | Rejected |
| C | Live inside the Bitewise repo / share Bitewise's database | Easy code sharing, but tight coupling. The user explicitly does not want this. | Rejected |

The user decided Liftwise is a separate project with its own database, and that Bitewise integrates only via API. Local-first (A) is the builder's recommendation; the user did not object.

## 5. Visual design: "Titanium"

Chosen after comparing Brutal, Carbon, Bold Sport, Glassmorphism and Y2K. It is a fusion:

- **From Bold Sport:** huge condensed uppercase headlines (Barlow Condensed 700/800) and high contrast.
- **From Glassmorphism:** frosted translucent panels over one soft, cool glow (top-right, low opacity). Never multiple colored blobs.
- **From Y2K:** chrome/metallic gradient on headline text and big numbers, a subtle gloss on primary buttons and checkmarks, and a faint grid in the top part of screens that fades out downward.

**Palette (no hue except signal red)**
- Background `#0c0c0e`; text `#ededf0`; secondary text at 45–55% opacity.
- Accent (titanium/silver) `#c9ccd6`: primary buttons, completed-set checks.
- Glow `#8fa3c8` at about 25% opacity, blurred.
- Glass panels: white at 5% fill, 10% border, 1px inner top highlight.
- **Signal red `#ff3b30`, used ONLY for:** the dial needle, the field currently being edited, the live-recording dot. Nothing else is red.

**Type**
- Headlines / big numbers: Barlow Condensed, with the chrome gradient on hero numbers.
- UI text: Inter.
- HUD / technical labels: JetBrains Mono in bracket style: `[KG]`, `PREV:[80 × 8]`, `STEP:[0.5]`, `REC 42:17`, `REST:[ON]`.

**Viewfinder motif:** thin corner brackets around the dial area, borrowed from the camera-HUD reference the user supplied.

**Android blur note:** real backdrop blur is limited or expensive on many Android devices. The glass panel component must fall back to a solid translucent fill (e.g. `rgba(22,22,26,.85)`) where blur is unavailable or slow. The design must still look right with the fallback.

### 5.1 Theme architecture
All colors, fonts, radii, the glow and the glass/gloss treatments come from one **theme object**, used through a hook or provider. Screens never hard-code colors. Titanium is the only theme shipped in v1. Adding a theme later should mean adding a theme file plus, at most, a few theme-specific component variants.

## 6. The radial dial

> **Status (2026-12-09):** partly superseded. Values are edited with the in-row ruler (`src/components/RulerCell.tsx`). The previous session shows in the row (`formatPrev`). The `PREV`/`STEP` readouts, the change since last time (`+2.5`) and the `REPS →` / `LOG SET` sheet actions below were dropped. The rest of this section is kept as background.

The signature control. Reference: the camera-viewfinder HUD image (arc of ticks, red needle at top center, mono bracket labels). The working prototype is in `titanium-dial.html`.

**As the value input (weight / reps / RPE)**
- Tapping a value cell on a set opens a bottom sheet with the dial. Tabs switch between the fields; which tabs appear depends on the exercise type (§7), e.g. `[KG] REPS RPE` for bench press, `[TIME]` for a plank.
- A horizontal drag rotates the tick arc under a fixed red needle. The value snaps to the step on release, with a short ease-out.
- Steps: weight uses the user's plate increment (default 0.5 kg / 1 lb, settable per exercise later); reps step 1; RPE step 0.5 between 6 and 10.
- Ticks: minor every step, mid every 2.5 kg, major every 5 kg, number labels every 10 kg. In lb mode: minor every 1 lb, mid every 5, major every 10, labels every 20 *(builder's call)*.
- Units: weights are stored in kg at full precision and rounded only for display, so lb users never see drift and PRs aren't triggered by rounding *(builder's call)*.
- Each tick crossed gives a light haptic.
- The big chrome readout in the middle shows the value. Under it: `PREV:[…]`, `STEP:[…]` and the delta versus last time (e.g. `+2.5`).
- Actions: `REPS →` (next field) and `LOG SET` (fill the set and mark it done).
- A plain number keyboard must stay available (tap the readout) for big jumps and for accessibility.
- Fling or momentum is optional. Precise, slow dragging matters more.

**As the rest timer**
- A 240° arc of ticks covers the rest duration. Elapsed ticks fade, and the red needle marks the remaining time.
- Dragging adds or removes 15 seconds. `SKIP` ends the rest.
- It starts automatically when a set is logged (default rest per exercise, global default 2:00). It vibrates at the end and sends a local notification if the app is in the background.

## 7. Features in v1

1. **Exercise library:** a bundled list of common exercises (name, equipment, primary muscle group, **exercise type**). Search and filter. Users can create custom exercises.
   **Exercise types** *(user decision: all in v1)*. Each type decides which fields a set has, which dial tabs appear, and how PRs, volume and charts work:
   | Type | Set fields | Dial tabs | PRs / volume |
   |---|---|---|---|
   | Weight × reps (bench press) | kg, reps, RPE | KG · REPS · RPE | heaviest, est. 1RM, most reps at a weight; volume = kg × reps |
   | Bodyweight reps (pull-up) | reps, RPE | REPS · RPE | most reps; no volume |
   | Weighted bodyweight (+kg dips) | added kg, reps, RPE | +KG · REPS · RPE | heaviest added, most reps; volume uses added kg |
   | Assisted bodyweight | assist kg, reps, RPE | −KG · REPS · RPE | least assistance at a rep count, most reps; no volume |
   | Duration (plank) | time, (optional added kg) | TIME | longest time |
   | Distance + time (run, row) | distance, time | DIST · TIME | longest distance, fastest pace |
   The TIME dial uses 5-second steps, and DIST uses 0.1 km / 0.1 mi.
2. **Routines:** named templates (e.g. "Push Day") with ordered exercises, each with target sets and rest time. Create, edit, reorder, delete.
3. **Live workout:** start from a routine or empty. Add or remove exercises and sets. Set types: normal, warm-up, drop, failure. The previous performance for the same exercise is shown per set. Running workout timer, volume, set count and PR count in the header. `FINISH` saves; discard needs a confirm. The workout survives the app being killed, and it resumes on the next open.
   **Supersets** *(user decision: in v1)*: two or more exercises can be grouped, in a routine or live. Within a group, logging moves to the next exercise in the group instead of the next set, and the rest timer starts only after the last exercise of the round. Groups are shown with a shared side bracket and a label (`SUPERSET:[A]`). Routines store the grouping too.
4. **Rest timer:** see §6.
5. **History:** a list of past workouts and a detail view. A finished workout can be edited.
6. **Personal records:** detected at log time (heaviest weight, best estimated 1RM using Epley, most reps at a weight). Flagged on the set and the workout summary.
7. **Progress:** a per-exercise chart (best set / est. 1RM / volume over time), plus a simple weekly volume or frequency view.
8. **Settings:** units (kg/lb), default rest, plate increment, haptics on/off.
9. **Backup:** export everything as a versioned JSON file (plus CSV for spreadsheets), and **restore** from that JSON on a new phone. Restore replaces all local data after a confirm; there is no merging. This is the safety net until sync exists *(builder's call)*.

**Set pre-fill and one-tap logging** *(builder's call, Hevy-like)*: each unfinished set is pre-filled with the weight and reps from the same set number in the last session of that exercise. If there is none, it uses the routine's target, and failing that the previous set in this workout. Tapping ✓ logs the pre-filled values as they are, without opening the dial. The dial is for changing values. Routines therefore store optional target weight and reps per set, not just a set count.

## 8. Phases

- **Phase 1 (this spec): the app, local-only.** No account, no server. Everything above.
- **Phase 2: the Liftwise backend.** Its own server and its own Postgres database (**Neon**, user decision 2026-12-03): accounts, sync from phone to cloud and back, and restore on a new phone. The phone never connects to Neon directly; it talks only to the Liftwise API, which holds the database credentials.
- **Phase 3: Bitewise integration via API.** Liftwise exposes, for example, `GET /api/v1/activity?from=&to=` → per-day `{date, trained: bool, durationMin, volumeKg, estKcal}`. Bitewise reads it with a user-granted token and adjusts calorie and protein targets on training days. Optionally Bitewise exposes a daily nutrition summary that Liftwise can show. Each side keeps working when the other is down.

Phase 1 should store data with stable IDs (UUIDs) and created/updated timestamps, so Phase 2 sync can be added without migrating data.

## 9. How it gets built (decided)

- **Expo (React Native) + Expo Router + TypeScript.** Same family as Bitewise's mobile app, but a fresh, independent project.
- **On-device database:** SQLite (`expo-sqlite`) with **Drizzle ORM**.
- **Server database (Phase 2):** Neon (Postgres), also with **Drizzle ORM**, so phone and server use one ORM. Prisma was considered and rejected: its SQLite support is experimental and React Native is not a supported runtime (user decision 2026-12-03: only fully supported libraries).
- **Exercise list:** built from [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain), trimmed to about 250 common exercises and mapped to our exercise types, muscles and equipment. No images in v1.
- **Dial and animation:** `react-native-svg` for ticks, with `react-native-gesture-handler` and `react-native-reanimated` so dragging stays smooth on the UI thread; `expo-haptics`.
- **Blur:** `expo-blur`, with the fallback from §5.

## 10. Left to the builder

- Exact SQLite schema and migrations approach.
- State management for the live workout.
- Navigation structure (tabs vs stack details), within the screens listed in §7.
- Which exercises from free-exercise-db make the bundled list, and how each maps to an exercise type.
- Chart library.
- Testing approach.
- Phase 2 API framework, auth and hosting (decided when Phase 2 is specced; database and ORM are fixed above).
