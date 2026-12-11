# Liftwise Data Flows

## 1. Active Workout (SQLite-First)

```
UI event (e.g. toggleSet, updateSet)
  -> useWorkout.act(db, (database) => repoFn(database, ...))
    -> Drizzle sync write to SQLite
    -> getWorkout(db, id) reloads full workout
  -> Zustand state updates -> UI re-renders
```

## 2. Rest Timer

```
Set completed -> shouldStartRest(flow, focus)
  -> useRest.start(db, restSec, now, nextLabel)
    -> persists endsAt/totalSec in SQLite settings
  -> TickingRestBar (1Hz useNow) renders countdown
```

## 3. Exercise Picker

```
WorkoutScreen -> router.push('/exercises?mode=pick&target=workout')
  -> User picks exercises -> usePickStore.setPick('workout', ids)
  -> Back to WorkoutScreen -> useFocusEffect reads takePick('workout')
  -> act(db, addExercise)
```

## 4. AI Coach & Sync

- **Workouts / Routines / Exercises:** synced via `useAccount().syncNow(db)` (soft deletes, `updatedAt`).
- **AI Coach (`src/ai/`):** `aiChats`, `aiMessages`, `aiProposals`, `coachNotes` are **local-only** (never synced).
  - `agent.ts` runs local tool calls against SQLite and sends turns to `POST /api/v1/ai/turn`.
