# Liftwise Patterns

Short templates to follow without reading multiple existing files.

## 1. DB Repo + Store Mutation

SQLite is the source of truth (`src/db/repos/`). Uses Drizzle's synchronous API (`.all()`, `.get()`, `.run()` — no `await`).

```ts
// src/db/repos/example.ts
export function updateItem(database: Db, id: string, name: string) {
  database.update(items).set({ name, updatedAt: Date.now() }).where(eq(items.id, id)).run();
}
```

From a screen or component, mutate through `act(db, fn)` so Zustand reloads from SQLite:

```ts
const act = useWorkout((state) => state.act);
act(db, (database) => updateItem(database, id, 'New Name'));
```

## 2. Screen in `app/`

- Keep `app/*.tsx` focused on layout and wiring.
- Extract sub-views into `src/components/` and helpers into `src/domain/` or `src/<feature>/helpers.ts`.
- Colors and fonts come **only** from `useTheme()` (never hardcode hex values).
- Tab screens pad their bottom with `useTabBarSpace()`.

```tsx
export default function ExampleScreen() {
  const { color, font } = useTheme();
  const bottomSpace = useTabBarSpace();
  return (
    <Backdrop>
      <ScrollView contentContainerStyle={{ paddingBottom: bottomSpace }}>
        <Text style={{ color: color.text, fontFamily: font.ui }}>...</Text>
      </ScrollView>
    </Backdrop>
  );
}
```

## 3. Logic & DB Tests

Test only `src/domain/`, `src/db/`, `src/backup/`, and `src/workout/` (no screen/component render tests).

```ts
import { createTestDb } from '../db/testDb';

test('example', () => {
  const db = createTestDb();
  // arrange -> act -> assert
});
```
