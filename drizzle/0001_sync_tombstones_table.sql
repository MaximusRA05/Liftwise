CREATE TABLE `syncTombstones` (
	`tbl` text NOT NULL,
	`id` text NOT NULL,
	`deletedAt` integer NOT NULL,
	PRIMARY KEY(`tbl`, `id`)
);
