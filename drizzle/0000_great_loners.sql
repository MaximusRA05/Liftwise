CREATE TABLE `exercises` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`equipment` text NOT NULL,
	`muscle` text NOT NULL,
	`isCustom` integer DEFAULT false NOT NULL,
	`restSec` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	`deletedAt` integer
);
--> statement-breakpoint
CREATE TABLE `routineExercises` (
	`id` text PRIMARY KEY NOT NULL,
	`routineId` text NOT NULL,
	`exerciseId` text NOT NULL,
	`position` integer NOT NULL,
	`supersetGroup` text,
	`restSec` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`routineId`) REFERENCES `routines`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`exerciseId`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `routineExercises_routineId_idx` ON `routineExercises` (`routineId`);--> statement-breakpoint
CREATE INDEX `routineExercises_exerciseId_idx` ON `routineExercises` (`exerciseId`);--> statement-breakpoint
CREATE TABLE `routineSets` (
	`id` text PRIMARY KEY NOT NULL,
	`routineExerciseId` text NOT NULL,
	`position` integer NOT NULL,
	`setType` text NOT NULL,
	`kg` real,
	`reps` integer,
	`durationSec` integer,
	`distanceM` real,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`routineExerciseId`) REFERENCES `routineExercises`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `routineSets_routineExerciseId_idx` ON `routineSets` (`routineExerciseId`);--> statement-breakpoint
CREATE TABLE `routines` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`position` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	`deletedAt` integer
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `workoutExercises` (
	`id` text PRIMARY KEY NOT NULL,
	`workoutId` text NOT NULL,
	`exerciseId` text NOT NULL,
	`position` integer NOT NULL,
	`supersetGroup` text,
	`restSec` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`workoutId`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`exerciseId`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `workoutExercises_workoutId_idx` ON `workoutExercises` (`workoutId`);--> statement-breakpoint
CREATE INDEX `workoutExercises_exerciseId_idx` ON `workoutExercises` (`exerciseId`);--> statement-breakpoint
CREATE TABLE `workoutSets` (
	`id` text PRIMARY KEY NOT NULL,
	`workoutExerciseId` text NOT NULL,
	`position` integer NOT NULL,
	`setType` text NOT NULL,
	`kg` real,
	`reps` integer,
	`rpe` real,
	`durationSec` integer,
	`distanceM` real,
	`completed` integer DEFAULT false NOT NULL,
	`completedAt` integer,
	`prs` text DEFAULT '[]' NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`workoutExerciseId`) REFERENCES `workoutExercises`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `workoutSets_workoutExerciseId_idx` ON `workoutSets` (`workoutExerciseId`);--> statement-breakpoint
CREATE TABLE `workouts` (
	`id` text PRIMARY KEY NOT NULL,
	`routineId` text,
	`name` text NOT NULL,
	`startedAt` integer NOT NULL,
	`finishedAt` integer,
	`note` text DEFAULT '' NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`routineId`) REFERENCES `routines`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `workouts_startedAt_idx` ON `workouts` (`startedAt`);--> statement-breakpoint
CREATE INDEX `workouts_finishedAt_idx` ON `workouts` (`finishedAt`);--> statement-breakpoint
CREATE INDEX `workouts_routineId_idx` ON `workouts` (`routineId`);