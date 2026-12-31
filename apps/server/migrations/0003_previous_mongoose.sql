PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_finished_games` (
	`id` text PRIMARY KEY NOT NULL,
	`ended_at` integer NOT NULL,
	`rival` text NOT NULL,
	`call_mode` integer NOT NULL,
	`language` text,
	`winner` text,
	`reason` text NOT NULL,
	`turns` integer NOT NULL,
	`ai_model` text,
	`ai_prompt_version` text,
	`ai_calls` integer,
	`ai_failures` integer,
	`ai_input_tokens` integer,
	`ai_output_tokens` integer,
	`ai_cost` integer,
	`ai_simple_took_over` integer
);
--> statement-breakpoint
INSERT INTO `__new_finished_games`("id", "ended_at", "rival", "call_mode", "language", "winner", "reason", "turns", "ai_model", "ai_prompt_version", "ai_calls", "ai_failures", "ai_input_tokens", "ai_output_tokens", "ai_cost", "ai_simple_took_over") SELECT "id", "ended_at", "rival", "call_mode", "language", "winner", "reason", "turns", "ai_model", "ai_prompt_version", "ai_calls", "ai_failures", "ai_input_tokens", "ai_output_tokens", "ai_cost", "ai_simple_took_over" FROM `finished_games`;--> statement-breakpoint
DROP TABLE `finished_games`;--> statement-breakpoint
ALTER TABLE `__new_finished_games` RENAME TO `finished_games`;--> statement-breakpoint
PRAGMA foreign_keys=ON;