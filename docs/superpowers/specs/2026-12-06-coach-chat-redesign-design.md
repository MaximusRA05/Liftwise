# Coach chat redesign (B2 · framed answers)

Mockup: `.superpowers/brainstorm/coach-chat/simpler.html`, phone "B2".

## Why
The coach chat looked like a default chat app, and the first redesign (B, "instrument log") was confusing. The owner liked B's look and asked for something simpler: B2.

## What changes (conversation screen, `app/(tabs)/coach.tsx`)
- **Header:** a dim mono `‹ CHATS` back link above a chrome `COACH` title (Barlow 800, 44). It replaces the `CHATS` ghost pill.
- **Your messages:** glass bubbles on the right (as today).
- **Coach answers:** bare Inter text on the left, framed by the viewfinder corner brackets (18 px, 1.5 px, 35% white, as on the dial). DESIGN.md allows one framed element per screen; the coach chat is a named exception, one frame per answer.
- **Lookups:** the grey mono "checked" line moves *below* its answer, worded `CHECKED YOUR WORKOUTS` (today: `Looked at …`, above).
- **Follow-up chips:** under the latest coach answer only, up to 2 glass chips. Tapping one sends its text as a new question.
- **Routine proposal:** the glass card stays (name in Barlow, one row per exercise with mono sets, chrome `Save routine` + ghost `Dismiss`).
- **Composer:** one glass pill with the placeholder "Ask the coach" and a round chrome send button with an up-arrow icon (an SVG line icon), in place of the `SEND` text button.
- `Thinking…`, errors and Retry stay as they are.

## Follow-ups: where they come from (my call)
- The chat prompt asks the coach to end each answer with one line: `FOLLOWUPS: question one | question two`.
- The app strips that line from the shown text and turns it into chips. This is a pure function in `src/domain/aiTools.ts`, with tests.
- If the line is missing or malformed, no chips show. Nothing else breaks.
- Rejected: a fixed pair under every answer (repetitive), and a dedicated tool (an extra request round per answer).

## Out of scope
The chat list screen (it only gets the same header style), the coach note, and the server's tools.

## Checks
- Jest for the follow-up parser.
- tsc and lint.
- Check by eye in the browser on web.

## Update: fresh chat on open, history on demand
- Each app session opens the Coach tab on an empty new chat, not the chat list. The open chat lives in component state only (it survives tab switches, nothing is persisted). An empty chat is not written to the DB until the first message is sent.
- History is its own page ("option B" in `.superpowers/brainstorm/coach-chat/history.html`), reached by a round glass history button in the chat header. A `+` button appears beside it once the chat has messages. The old `‹ CHATS` link is gone.
- History page: `‹ CHAT` back link, chrome `HISTORY` title, chats grouped under `TODAY` and `EARLIER` (pure `historyRows` in `src/domain/aiTools.ts`, tested), the open chat shows `OPEN`, a `New chat` button at the bottom. Android hardware back returns to the chat. Deleting the open chat drops you to a fresh new chat.
- Empty chat: a dim hint and three stacked starter chips (`Plan today`, `How is my week going?`, `Compare to last week`) just above the composer.

## Update: motion
Approved mockups: `.superpowers/brainstorm/coach-chat/motion.html` (chat) and `history-motion.html` (option C, "Title roll", plus the delete animation). Summary in DESIGN.md §5, row "Coach motion". All of it is reanimated on the UI thread, liquid ease, nothing loops, always plays.
- Only items new this session animate. Opening a chat from history records its item keys as known, so they appear at rest.
- Chat: starters rise 30 ms apart and sink on send; send button squash plus the arrow shooting up; the user bubble pours in (bottom right origin). While the coach works, a `CornerBrackets` frame (corners fly in from the centre) shows a mono line for the latest lookup (`lookupLabel`, tested) with one sheen per lookup. `turnAnswered` (tested) decides when the frame gives way to the answer, which stretches from the frame's height; paragraphs, the `CHECKED` line and the follow-up chips then rise in turn.
- Save routine: `PourButton` (chrome pours up, label flips to `SAVED`), Dismiss fades, one sheen. The routine is already saved when the moment starts; the card reloads into its caption 750 ms later.
- Chat and History share one clock (`src/ui/coachMotion.ts`, 440 ms). Both pages stay mounted; each element derives its own window from the clock. Android back runs the same animated back. A tap during a running switch is ignored.
- Deleting a chat: the row squashes then slides out (`rowDelete`), then rows below glide up (`LinearTransition`).
- Approximations: chat items and history rows rise or sink one by one by index (capped), not per DOM child; if the coach writes text between lookups the thinking frame stays until the turn's last reply; the answer frame is a new frame that stretches from the thinking frame's height rather than the same view.
