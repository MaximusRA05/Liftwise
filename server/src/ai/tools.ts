// Tool schemas. The handlers run in the app, against the user's SQLite data.

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object' as const,
  properties,
  required,
  additionalProperties: false as const,
});

const setShape = obj({
  reps: { type: 'integer' },
  weightKg: { type: 'number' },
  durationSec: { type: 'integer' },
  distanceM: { type: 'number' },
});

const tool = (name: string, description: string, input_schema: ReturnType<typeof obj>) => ({
  name,
  description,
  input_schema,
  strict: true as const,
});

export const CHAT_TOOLS = [
  tool('get_profile', "The user's unit preference (kg or lb) and today's date.", obj({})),
  tool(
    'list_exercises',
    'List exercises (id, name, type, muscle, equipment). Pass query to filter by name.',
    obj({ query: { type: 'string' } }),
  ),
  tool(
    'recent_workouts',
    'The most recent finished workouts: date, name, volume, sets, PRs and exercise names.',
    obj({ limit: { type: 'integer', minimum: 1, maximum: 20 } }, ['limit']),
  ),
  tool('workout_detail', 'Every set of one workout.', obj({ workoutId: { type: 'string' } }, ['workoutId'])),
  tool(
    'exercise_history',
    "One exercise's history over time (last 30 points) for its main metric.",
    obj({ exerciseId: { type: 'string' } }, ['exerciseId']),
  ),
  tool(
    'weekly_summary',
    'Workouts, volume and sets per week for the last N weeks.',
    obj({ weeks: { type: 'integer', minimum: 1, maximum: 26 } }, ['weeks']),
  ),
  tool('list_routines', "The user's saved routines with their exercises.", obj({})),
  tool(
    'propose_routine',
    'Show the user a routine to approve. Writes nothing. Give routineId to change an existing routine, omit it for a new one. Weights in kg.',
    obj(
      {
        routineId: { type: 'string' },
        name: { type: 'string' },
        exercises: {
          type: 'array',
          items: obj(
            { exerciseId: { type: 'string' }, sets: { type: 'array', items: setShape }, restSec: { type: 'integer' } },
            ['exerciseId', 'sets'],
          ),
        },
      },
      ['name', 'exercises'],
    ),
  ),
];
