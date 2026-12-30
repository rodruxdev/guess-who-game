CREATE TABLE `finished_games` (
	`id` text PRIMARY KEY NOT NULL,
	`ended_at` integer NOT NULL,
	`rival` text NOT NULL,
	`call_mode` integer NOT NULL,
	`language` text NOT NULL,
	`winner` text,
	`reason` text NOT NULL,
	`turns` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `reports` (
	`id` text PRIMARY KEY NOT NULL,
	`reported_at` integer NOT NULL,
	`reason` text,
	`language` text NOT NULL,
	`text` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `reports_reported_at` ON `reports` (`reported_at`);