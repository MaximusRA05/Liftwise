CREATE TRIGGER `exercises_sync_del` AFTER DELETE ON `exercises` BEGIN
	INSERT OR REPLACE INTO `syncTombstones` (`tbl`, `id`, `deletedAt`) VALUES ('exercises', OLD.`id`, MAX(CAST(ROUND((julianday('now') - 2440587.5) * 86400000) AS INTEGER), OLD.`updatedAt`));
END;
--> statement-breakpoint
CREATE TRIGGER `exercises_sync_ins` AFTER INSERT ON `exercises` BEGIN
	DELETE FROM `syncTombstones` WHERE `tbl` = 'exercises' AND `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `routines_sync_del` AFTER DELETE ON `routines` BEGIN
	INSERT OR REPLACE INTO `syncTombstones` (`tbl`, `id`, `deletedAt`) VALUES ('routines', OLD.`id`, MAX(CAST(ROUND((julianday('now') - 2440587.5) * 86400000) AS INTEGER), OLD.`updatedAt`));
END;
--> statement-breakpoint
CREATE TRIGGER `routines_sync_ins` AFTER INSERT ON `routines` BEGIN
	DELETE FROM `syncTombstones` WHERE `tbl` = 'routines' AND `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `routineExercises_sync_del` AFTER DELETE ON `routineExercises` BEGIN
	INSERT OR REPLACE INTO `syncTombstones` (`tbl`, `id`, `deletedAt`) VALUES ('routineExercises', OLD.`id`, MAX(CAST(ROUND((julianday('now') - 2440587.5) * 86400000) AS INTEGER), OLD.`updatedAt`));
END;
--> statement-breakpoint
CREATE TRIGGER `routineExercises_sync_ins` AFTER INSERT ON `routineExercises` BEGIN
	DELETE FROM `syncTombstones` WHERE `tbl` = 'routineExercises' AND `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `routineSets_sync_del` AFTER DELETE ON `routineSets` BEGIN
	INSERT OR REPLACE INTO `syncTombstones` (`tbl`, `id`, `deletedAt`) VALUES ('routineSets', OLD.`id`, MAX(CAST(ROUND((julianday('now') - 2440587.5) * 86400000) AS INTEGER), OLD.`updatedAt`));
END;
--> statement-breakpoint
CREATE TRIGGER `routineSets_sync_ins` AFTER INSERT ON `routineSets` BEGIN
	DELETE FROM `syncTombstones` WHERE `tbl` = 'routineSets' AND `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `workouts_sync_del` AFTER DELETE ON `workouts` BEGIN
	INSERT OR REPLACE INTO `syncTombstones` (`tbl`, `id`, `deletedAt`) VALUES ('workouts', OLD.`id`, MAX(CAST(ROUND((julianday('now') - 2440587.5) * 86400000) AS INTEGER), OLD.`updatedAt`));
END;
--> statement-breakpoint
CREATE TRIGGER `workouts_sync_ins` AFTER INSERT ON `workouts` BEGIN
	DELETE FROM `syncTombstones` WHERE `tbl` = 'workouts' AND `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `workoutExercises_sync_del` AFTER DELETE ON `workoutExercises` BEGIN
	INSERT OR REPLACE INTO `syncTombstones` (`tbl`, `id`, `deletedAt`) VALUES ('workoutExercises', OLD.`id`, MAX(CAST(ROUND((julianday('now') - 2440587.5) * 86400000) AS INTEGER), OLD.`updatedAt`));
END;
--> statement-breakpoint
CREATE TRIGGER `workoutExercises_sync_ins` AFTER INSERT ON `workoutExercises` BEGIN
	DELETE FROM `syncTombstones` WHERE `tbl` = 'workoutExercises' AND `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `workoutSets_sync_del` AFTER DELETE ON `workoutSets` BEGIN
	INSERT OR REPLACE INTO `syncTombstones` (`tbl`, `id`, `deletedAt`) VALUES ('workoutSets', OLD.`id`, MAX(CAST(ROUND((julianday('now') - 2440587.5) * 86400000) AS INTEGER), OLD.`updatedAt`));
END;
--> statement-breakpoint
CREATE TRIGGER `workoutSets_sync_ins` AFTER INSERT ON `workoutSets` BEGIN
	DELETE FROM `syncTombstones` WHERE `tbl` = 'workoutSets' AND `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `settings_sync_del` AFTER DELETE ON `settings` WHEN OLD.`key` IN ('unit', 'defaultRestSec', 'plateStepKg', 'haptics') BEGIN
	INSERT OR REPLACE INTO `syncTombstones` (`tbl`, `id`, `deletedAt`) VALUES ('settings', OLD.`key`, MAX(CAST(ROUND((julianday('now') - 2440587.5) * 86400000) AS INTEGER), OLD.`updatedAt`));
END;
--> statement-breakpoint
CREATE TRIGGER `settings_sync_ins` AFTER INSERT ON `settings` WHEN NEW.`key` IN ('unit', 'defaultRestSec', 'plateStepKg', 'haptics') BEGIN
	DELETE FROM `syncTombstones` WHERE `tbl` = 'settings' AND `id` = NEW.`key`;
END;
