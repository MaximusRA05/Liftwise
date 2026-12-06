import { sqliteTable, text, integer, real, index, primaryKey } from 'drizzle-orm/sqlite-core';
import type { ExerciseType, PrKind, SetType } from '../domain/types';

// Conventions: every id is a text UUID, every time is integer epoch ms.

export const exercises = sqliteTable('exercises', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  type: text('type').$type<ExerciseType>().notNull(),
  equipment: text('equipment').notNull(),
  muscle: text('muscle').notNull(),
  isCustom: integer('isCustom', { mode: 'boolean' }).notNull().default(false),
  restSec: integer('restSec'),
  createdAt: integer('createdAt').notNull(),
  updatedAt: integer('updatedAt').notNull(),
  deletedAt: integer('deletedAt'),
});

export const routines = sqliteTable('routines', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  position: integer('position').notNull(),
  createdAt: integer('createdAt').notNull(),
  updatedAt: integer('updatedAt').notNull(),
  deletedAt: integer('deletedAt'),
});

export const routineExercises = sqliteTable(
  'routineExercises',
  {
    id: text('id').primaryKey(),
    routineId: text('routineId')
      .notNull()
      .references(() => routines.id, { onDelete: 'cascade' }),
    exerciseId: text('exerciseId')
      .notNull()
      .references(() => exercises.id),
    position: integer('position').notNull(),
    supersetGroup: text('supersetGroup'),
    restSec: integer('restSec'),
    createdAt: integer('createdAt').notNull(),
    updatedAt: integer('updatedAt').notNull(),
  },
  (t) => [
    index('routineExercises_routineId_idx').on(t.routineId),
    index('routineExercises_exerciseId_idx').on(t.exerciseId),
  ],
);

export const routineSets = sqliteTable(
  'routineSets',
  {
    id: text('id').primaryKey(),
    routineExerciseId: text('routineExerciseId')
      .notNull()
      .references(() => routineExercises.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    setType: text('setType').$type<SetType>().notNull(),
    kg: real('kg'),
    reps: integer('reps'),
    durationSec: integer('durationSec'),
    distanceM: real('distanceM'),
    createdAt: integer('createdAt').notNull(),
    updatedAt: integer('updatedAt').notNull(),
  },
  (t) => [index('routineSets_routineExerciseId_idx').on(t.routineExerciseId)],
);

export const workouts = sqliteTable(
  'workouts',
  {
    id: text('id').primaryKey(),
    routineId: text('routineId').references(() => routines.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    startedAt: integer('startedAt').notNull(),
    finishedAt: integer('finishedAt'),
    note: text('note').notNull().default(''),
    createdAt: integer('createdAt').notNull(),
    updatedAt: integer('updatedAt').notNull(),
  },
  (t) => [
    index('workouts_startedAt_idx').on(t.startedAt),
    index('workouts_finishedAt_idx').on(t.finishedAt),
    index('workouts_routineId_idx').on(t.routineId),
  ],
);

export const workoutExercises = sqliteTable(
  'workoutExercises',
  {
    id: text('id').primaryKey(),
    workoutId: text('workoutId')
      .notNull()
      .references(() => workouts.id, { onDelete: 'cascade' }),
    exerciseId: text('exerciseId')
      .notNull()
      .references(() => exercises.id),
    position: integer('position').notNull(),
    supersetGroup: text('supersetGroup'),
    restSec: integer('restSec'),
    createdAt: integer('createdAt').notNull(),
    updatedAt: integer('updatedAt').notNull(),
  },
  (t) => [
    index('workoutExercises_workoutId_idx').on(t.workoutId),
    index('workoutExercises_exerciseId_idx').on(t.exerciseId),
  ],
);

export const workoutSets = sqliteTable(
  'workoutSets',
  {
    id: text('id').primaryKey(),
    workoutExerciseId: text('workoutExerciseId')
      .notNull()
      .references(() => workoutExercises.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    setType: text('setType').$type<SetType>().notNull(),
    kg: real('kg'),
    reps: integer('reps'),
    rpe: real('rpe'),
    durationSec: integer('durationSec'),
    distanceM: real('distanceM'),
    completed: integer('completed', { mode: 'boolean' }).notNull().default(false),
    completedAt: integer('completedAt'),
    prs: text('prs', { mode: 'json' }).$type<PrKind[]>().notNull().default([]),
    createdAt: integer('createdAt').notNull(),
    updatedAt: integer('updatedAt').notNull(),
  },
  (t) => [index('workoutSets_workoutExerciseId_idx').on(t.workoutExerciseId)],
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(), // JSON-encoded
  updatedAt: integer('updatedAt').notNull(),
});

/** Deletes waiting to sync. Filled by triggers on every synced table (see the sync_tombstones migration). */
export const syncTombstones = sqliteTable(
  'syncTombstones',
  {
    tbl: text('tbl').notNull(),
    id: text('id').notNull(),
    deletedAt: integer('deletedAt').notNull(),
  },
  (t) => [primaryKey({ columns: [t.tbl, t.id] })],
);

// --- AI coach: local only, never synced (no sync triggers, not part of backups) ---

export const aiChats = sqliteTable('aiChats', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  createdAt: integer('createdAt').notNull(),
  updatedAt: integer('updatedAt').notNull(),
});

/** `content` is the exact API content (string or blocks, thinking included) as JSON. Append only. */
export const aiMessages = sqliteTable(
  'aiMessages',
  {
    id: text('id').primaryKey(),
    chatId: text('chatId')
      .notNull()
      .references(() => aiChats.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    role: text('role').$type<'user' | 'assistant'>().notNull(),
    content: text('content').notNull(),
    createdAt: integer('createdAt').notNull(),
  },
  (t) => [index('aiMessages_chatId_idx').on(t.chatId)],
);

export const aiProposals = sqliteTable(
  'aiProposals',
  {
    id: text('id').primaryKey(),
    messageId: text('messageId')
      .notNull()
      .references(() => aiMessages.id, { onDelete: 'cascade' }),
    toolUseId: text('toolUseId').notNull(),
    payload: text('payload').notNull(), // JSON
    status: text('status').$type<'pending' | 'saved' | 'dismissed'>().notNull().default('pending'),
    routineId: text('routineId'),
    createdAt: integer('createdAt').notNull(),
  },
  (t) => [index('aiProposals_messageId_idx').on(t.messageId)],
);

export const coachNotes = sqliteTable('coachNotes', {
  workoutId: text('workoutId')
    .primaryKey()
    .references(() => workouts.id, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  createdAt: integer('createdAt').notNull(),
});
