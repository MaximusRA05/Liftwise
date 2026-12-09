# Liftwise design: "Titanium"

The source of truth for how Liftwise looks, moves and feels. Read this before touching any screen or component.
Exact values (hex codes, font names, radii) live in `src/theme/titanium.ts`. This file explains the rules for using them.
Background: `docs/superpowers/specs/2026-12-03-liftwise-design.md` §5–6. Reference mockup: `.superpowers/brainstorm/1561-1796294660/content/titanium-dial.html`.

## 1. The feeling

An adult, precise instrument: a camera viewfinder or a machined titanium tool, not a candy-colored fitness app.
Dark, quiet, almost colorless, with three loud things: big chrome numbers, the red needle, and the glow.

Three sources, fused:
- **Bold Sport:** huge condensed uppercase headlines, high contrast.
- **Glassmorphism:** frosted panels over a single soft, cool glow. Never several colored blobs.
- **Y2K chrome:** a metallic gradient on hero text and numbers, brushed chrome on primary buttons, checks and the active tab pill, a faint grid fading down from the top.

**Test for any new UI:** does it look like it belongs on the dial screen? If it would fit in a generic Material or iOS template app, it isn't finished.

## 2. Color

| Role | Token | Use |
|---|---|---|
| Canvas | `color.bg` | Every screen and scene background. Never pure black or white. |
| Primary text | `color.text` | Content and values. |
| Secondary text | `color.textDim` | Labels, metadata, inactive icons. |
| Accent (silver) | `color.accent` + `color.accentInk` | Primary buttons, completed-set checks, the active tab pill. Text or icons on the accent use `accentInk`. |
| Glow | `color.glow` at `glowOpacity` | One blurred glow, top-right, drawn by `Backdrop`. |
| Signal red | `color.signal` | **Only** the dial needle, the field being edited, and the REC dot. Nothing else, including errors and delete buttons. |
| Glass | `glassFill` / `glassBorder` / `glassFallback` | Panels. Use the `Glass` component, never hand-rolled. |

- There are no other hues: no green "success" and no blue links. State is shown with silver against dim, with weight, and with motion.
- Destructive actions use plain text plus a confirm step, not red.
- Never write a hex or `rgba()` outside `titanium.ts` (a test enforces this).

## 3. Type

| Role | Token | Style |
|---|---|---|
| Screen titles, hero numbers | `font.display` / `font.displayHeavy` | Barlow Condensed, UPPERCASE, tight. Hero numbers use `ChromeText`. |
| Body and UI | `font.ui` / `font.uiBold` | Inter. Sentence case. |
| HUD and technical labels | `font.mono` (`Mono`) | JetBrains Mono, UPPERCASE, letter-spaced, bracket style: `[KG]`, `PREV:[80 × 8]`, `REC 42:17`. |

- Chrome is for the one or two most important numbers or words on a screen. On everything, it stops meaning anything.
- Mono is for data and labels the instrument "prints". Sentences and buttons people read stay in Inter.

## 4. Surfaces and layout

- **Layering, from back to front:** `bg` → `Backdrop` (glow and grid) → `Glass` panels → content → the floating `GlassTabBar`.
- **Spacing scale (4pt):** 4 · 8 · 12 · 16 · 24 · 32 · 48. Screen side padding 16; gap between panels 12; padding inside panels 12 (as in the mockup). New code uses only these values. Old off-scale values (6, 10, 14) move to the scale as each screen is polished.
- **Radii:** `sm` for chips and small cells, `md` for inputs and rows, `lg` for panels and sheets, `pill` for buttons, tabs and toggles.
- **Viewfinder motif:** thin corner brackets frame the hero element, such as the dial or a key stat. Use at most one framed element per screen.
- **Phone-sized on web:** content and floating chrome have a capped width (the tab bar caps at 440). Never stretch rows across a desktop window.
- Tab screens pad their bottom with `useTabBarSpace()`.

## 5. Motion

Motion is **liquid but heavy, like molten titanium**: shapes stretch and thin while they move, then pull back together. Quick, with weight. Nothing bounces, wobbles or overshoots its resting shape.

Shared values live in `src/ui/liquid.ts`: `LIQUID_EASE` = `Easing.bezier(0.3, 0.7, 0.2, 1)`, `LIQUID_MS` = 300, `SHEEN_MS` = 420.

| Kind | Spec | Example |
|---|---|---|
| Moving indicator | Stretch: the edge facing the target arrives by 45% of the move, the other edge follows from 30%, the shape thins to `scaleY` 0.78 mid-move. `stretchFrame` (`src/domain/liquid.ts`), `LIQUID_MS`, `LIQUID_EASE` | Tab pill |
| Pill drag | Touch the tab pill and it lifts: grows 16% and its chrome fades into a clear glass lens that magnifies the icon under it 18%. Drag from anywhere on the bar (8 px slop) and it follows the finger on a critically damped spring, stretches with speed (up to 1.32 × wide) and rubber-bands up to 28 px past the ends. Each tab crossed gives a selection tick. Let go: it settles on the nearest tab (a flick carries 100 ms ahead), the lens turns back to metal, and only then the page changes, as on iOS. Rules in `src/domain/tabDrag.ts` | Tab pill |
| Press (chrome) | Squash `useSquash`: 1.05 × 0.86 → 0.98 × 1.03 → rest, `LIQUID_MS` | Primary `GlossButton`, `CheckBox` |
| Press (glass) | Scale to ~0.92–0.96, immediate | Ghost buttons, tabs |
| Sheen | One diagonal light band sweeps across, `SHEEN_MS`, once per move or press. Primary chrome only | Tab pill, primary button |
| Appear (liquid) | Rise 26 px squashed 1.5 × 0.5, through 0.94 × 1.08, to rest, `LIQUID_MS` | Pick tray chips |
| Appear | `FadeIn` 150–200 ms | Tab label, list rows, app after launch |
| Row done | The set row's done tint cross-fades, 200 ms `LIQUID_EASE`, on tick and untick | Set row |
| Set appear | Liquid appear (`chipIn`) when a set is added | Set row |
| Set collapse | Height and opacity go to 0, `LIQUID_MS` (`rowOut`), then unmount | Deleted set |
| Swipe delete (set) | Drag a set row left (12 px slop, a vertical move cancels it). A glass `DELETE` pill sits under it. Past 50% of the row width the pill arms: it grows 8% and cross-fades to `Metal`, with a light haptic. Let go armed: the row slides off left while thinning to `scaleY` 0.6 (240 ms, `LIQUID_EASE`), then collapses (`rowOut`). Let go short: it slides back, `LIQUID_MS`. Then a glass `UndoToast` pill (`SET n DELETED` · `UNDO`, a 2 px line shrinking over 4 s) rises like the rest bar, above it when one shows. A new delete replaces it. Undo brings the set back with the set appear (`chipIn`) | Live workout set row |
| Swipe reveal (routine) | Drag a routine card left to show a glass `DELETE` pill under it. Past 50 px it rests open at 100 px, otherwise it snaps back, `LIQUID_MS`. One card open at a time. The pill opens the routine delete confirm (`ActionMenu`). Keep slides the card shut. Delete collapses it (`rowOut`) and the cards below glide up (`LinearTransition`, `LIQUID_MS`, `LIQUID_EASE`). No red | Train routine card |
| PR moment | Only for a live completion (not a remount or an unticked set): the PR badge rises in with the liquid appear and a smaller sheen passes at 60% of it, plus a sheen over the row. No red. Heavy haptic | Set row PR badge |
| Rest appear | The bar rises 40 px squashed 1.06 × 0.6, through 0.98 × 1.04, to rest, `LIQUID_MS` (`barIn`) | Rest bar |
| Rest sink | Acknowledge, skip, or a tick starting the next rest: the bar stretches, then drops 110 px while fading, `LIQUID_MS` (`barOut`). A new rest sinks the old bar as the new one rises | Rest bar |
| Rest expand | Bar height follows its content between collapsed, expanded and GO, `LIQUID_MS`, with a brief thin to `scaleY` 0.94 | Rest bar |
| Needle glide | The needle moves one second at a time, linear to match the clock. A +/-15 s adjust snaps, 180 ms `Easing.out` | Rest dial |
| GO pour | When rest ends, chrome pours up from the bottom of the bar (height 0 to full, `LIQUID_MS`) with a squash and one sheen, then a static GO waits for a tap. Heavy haptic. Skipped if the end was missed in the background | Rest bar |
| Slide to finish | Drag the chrome knob right; chrome fills the track behind it. Released under 90% of travel it slides back, `LIQUID_MS` `LIQUID_EASE`. At 90% the knob glides to the end and the chrome flows across the rest of the track (`LIQUID_MS`), the knob fades, the label reads DONE, then the workout finishes. Light haptic on grab, success on finish. Replaces the finish confirm; the label says how many unlogged sets drop | Workout header |
| Chart grow and draw | Bars grow from the baseline, `LIQUID_MS`, 25 ms stagger per bar. Line draws over 300 ms after 120 ms, dots fade in (120 ms) as the line reaches them, the latest point and glow scale 0 to 1 at 400 ms. Plays on first open and on tab focus, not on Back from a pushed screen | Progress charts |
| List stagger | On the first History focus of an app session, the first 8 cards rise 14 px while fading in, `LIQUID_MS`, 30 ms stagger. Later renders and cards past 8 appear plainly | History |
| Coach surfaces | The tab opens on a fresh empty chat each app session (saved only after the first send). Chat header: the chrome `COACH` title with round 36 px glass icon buttons on the right, a history button always and a `+` new-chat button once the chat has messages. Empty chat: a dim hint and three stacked glass starter chips above the composer. History is its own page: a dim mono `‹ CHAT` back link above a chrome `HISTORY` title, chats grouped under mono `TODAY` / `EARLIER` labels (the open one reads `OPEN`), and a chrome `New chat` button above the tab bar. The user's question is a glass bubble on the right. The coach's answer is bare Inter text on the left inside viewfinder corner brackets (18 px, 1.5 px, 35% white): the one exception to "one framed element per screen", one frame per answer. Below each answer a mono dim line `CHECKED YOUR WORKOUTS` names what it looked at, and under the latest answer up to two glass follow-up chips send a new question when tapped. A viewfinder frame with a mono lookup line while waiting. A proposed routine is a glass card (name, exercises, sets) with one primary `Save routine` and a ghost `Dismiss`; afterwards it reads `SAVED` or `DISMISSED`. The composer is one glass pill with a round chrome send button (up-arrow line icon). The coach note appears as the message of the finish summary and as a glass `COACH` card in history detail. No red | Coach tab |
| Coach motion | Same liquid ease (300 ms or less), nothing loops, always plays. Only items that are new this session animate; a chat opened from history appears at rest. Empty chat: hint and starter chips rise 14 px, 30 ms apart. Send: the send button squashes and the arrow shoots up and returns; the user's bubble pours in from the composer (flat, stretches tall, settles; origin bottom right). Thinking: the four corner brackets fly in from the centre of the frame and lock on; a mono dim line names the current lookup (`CHECKING YOUR WORKOUTS`, else `THINKING`), rising in each time it changes with one sheen over the frame per lookup. Answer: the frame stretches to the answer's height, paragraphs rise 40 ms apart, then the `CHECKED YOUR` line, then the follow-up chips 30 ms apart. Save routine: chrome pours up from the bottom of the button like the rest bar GO, the label flips to `SAVED`, Dismiss fades out, one sheen over the card. Chat and History (title roll): the title rolls up and out while the other rolls in from below with a slight stretch; chat items sink (28 px, squashed, 25 ms reverse stagger), the composer drops 60 px and the header icons shrink away, while history labels and rows rise 30 ms apart and `New chat` rises from 60 px; going back runs the reverse; 440 ms in all, and Android back runs the same animated back. Delete a chat: the row squashes flat, then slides left shrinking and fading (240 ms), then the rows below glide up. No red | Coach tab |
| Chip slide | One chrome pill slides behind the selected chip with the stretch (`stretchFrame`), `LIQUID_MS`. A new tap mid-move retargets from the pill's current shape | Settings chips |
| Dial expand | Height animates between 0 and the content's height, `LIQUID_MS`, with a fade. Content stays mounted after the first open | Default rest dial |
| Snap to a value | `withTiming` ~150–200 ms, `Easing.out` | Dial snap on release |
| Launch | `LaunchSkeleton`: Train screen bones with a looping sheen (1100 ms, 80 ms stagger) while the DB and fonts load | App start |
| Screen change | Tabs share one still `Backdrop`; the content fades and glides 24 px, `LIQUID_MS` on the liquid curve, and the outgoing page is gone before the incoming one shows. `fullScreenModal` for the live workout | |

- **Named exceptions.** GO is a static state that waits for acknowledgement, not an animation that loops. Staggers may total about 500 ms while each item moves for 300 ms or less.
- Animate on the UI thread (reanimated shared values), never with `setState` per frame.
- Nothing loops or pulses, except the REC dot while a workout is live and the launch-skeleton sheen.
- Keep animations at 300 ms or less (the sheen is decoration over a shape that has already settled). Nothing should make the lifter wait between sets.
- **Motion always plays.** The app ignores the OS reduce-motion setting (`ReducedMotionConfig` `ReduceMotion.Never` in `app/_layout.tsx`); the owner decided motion is part of the product.
- **Haptics follow the user's setting** (`getSettings(db).haptics`): a selection tick for each dial step, a light impact for commits such as logging a set, and a heavy impact that marks a PR and the end of rest. Haptic calls end with `.catch(() => undefined)` because web has no haptics.

## 6. Components (use these before building new ones)

`Glass`, `Metal` (the shared brushed-chrome layer), `Sheen` (the moving light band), `LaunchSkeleton`, `RecChip`, `Backdrop`, `ChromeText`, `Mono`, `GlossButton`, `CheckBox`, `FilterChip`, `StatTile`, `ActionMenu` (`src/ui`) · `GlassTabBar`, `TabIcon` (`src/navigation`) · `Dial`, `DialSheet`, `RestDial` (`src/dial`) · `SetRow`, `ExerciseBlock`, `LineChart`, `BarChart` (`src/components`).

- Uppercase display text uses the `textTransform: 'uppercase'` style, not `.toUpperCase()`. The stored text and screen readers keep normal case, and tests find names as written.
- Icons are hand-drawn SVG line icons on a 24px grid, stroke 1.8, round caps, no fill (see `TabIcon`). No icon fonts or emoji.
- Use one primary `GlossButton` per screen at most. Other actions are glass or text buttons.

## 6a. Exact details from the mockup

`titanium-dial.html` only shows the live workout and the rest timer. Everything else in this file (tab bar, History, Progress, Settings) extends that style. If the two disagree, the mockup wins.

- **Glass:** besides fill, border and blur, every panel has a 1px inner top highlight (white at about 8%).
- **Grid:** 24px cells, fading to nothing by about 60% of the screen height.
- **Type sizes:**
  - Screen title: Barlow 800, 44px, line-height 0.86, chrome.
  - Section or exercise name: Barlow 700, 20px, uppercase, no chrome.
  - Hero readouts: 54px (dial), 80px (rest timer), chrome, with a smaller unit (`KG`) beside them.
  - Body and rows: Inter 12.5px.
  - Mono labels: 9–11px, letter-spacing 0.5, at 40–55% opacity.
- **Numbers** always use tabular (fixed-width) figures so they don't jiggle while changing.
- **Brushed chrome** (`Metal`: primary buttons, checks, active tab pill, badges): a light metal body gradient (`theme.metal.body`), a white top highlight and bottom reflection, seeded horizontal grain, and a rim (1px inset dark stroke, 1px top light line, soft bottom shade). Ink on it is `metal.ink` with a 0/1 `inkShadow`. Grain is drawn only on surfaces at least 32px tall; smaller ones (checks, badges) get the gradients and rim only. The parent supplies `overflow: 'hidden'` and the radius.
- **Set rows:**
  - Done rows get a faint 4% white background and a brushed chrome check.
  - The active row gets a 25% white outline.
  - The field being edited gets a 1px signal-red border.
  - Empty values show as a dim `—`.
  - The checkbox is a 22px square with 7px corners.
- **Dial:**
  - Ticks are drawn in three strengths: major ~95%, mid ~60%, minor ~30% opacity.
  - Number labels are mono, 9px, at 50%.
  - The arc fades out toward both edges.
  - The needle is a red triangle plus a thin red line.
  - Corner brackets: 18px, 1.5px stroke, 35% white, rounded outer corner.
- **Rest dial:** ticks for time that has passed drop to about 12% opacity.
- **Sheet:**
  - Bottom sheet with 28px top corners, a darker glass fill and a 36×4 grab handle.
  - Field tabs in mono (`[KG] REPS RPE`): active at full strength, inactive at 35%.
  - Actions: a glass "ghost" pill (`REPS →`) beside a chrome primary (`LOG SET`).
- **REC dot:** 6px red dot with a soft red glow. This is the one allowed glow besides the background glow.

## 7. Copy

- Short and declarative. Labels are nouns (`HISTORY`, `REST`); buttons are verbs (`LOG SET`, `FINISH`).
- No exclamation marks, emoji or "Great job!" cheerleading. The instrument reports, the lifter judges.
- Empty states say what to do next in one line.

## 8. Don'ts

- Default platform chrome: white headers, stock tab bars, system blue.
- Extra colors, gradients on backgrounds, or more than one glow.
- Chrome on everything.
- Red for anything except needle, edited field and REC.
- Shadows used for depth (the REC dot's glow is the only exception). Depth comes from glass, borders and the glow.
- Bouncy or overshooting springs, spinners where a skeleton or instant render would do.

## 9. Open questions (owner to decide)

- Light theme: never, or a later "Titanium Light"?
- Should the list-row stagger or press feedback be stronger or calmer than above?

## 10. Sign-in screen

`app/sign-in.tsx`, a modal. A centred chrome `LIFTWISE` wordmark with a mono dim subtitle. At the bottom: a chrome `Metal` pill "Continue with Google" (Google's four-colour G on a dark disc, colours from `brand.google` in the theme), an `OR` divider, glass email and password fields, the email button, then a dim link line ("New here? Create account" · "Not now"). Errors are dim text, never red. Shown once on first launch, and from the Settings "Sign in to back up" row.
