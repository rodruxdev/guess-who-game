ALTER TABLE `finished_games` ADD `ai_model` text;--> statement-breakpoint
ALTER TABLE `finished_games` ADD `ai_prompt_version` text;--> statement-breakpoint
ALTER TABLE `finished_games` ADD `ai_calls` integer;--> statement-breakpoint
ALTER TABLE `finished_games` ADD `ai_failures` integer;--> statement-breakpoint
ALTER TABLE `finished_games` ADD `ai_input_tokens` integer;--> statement-breakpoint
ALTER TABLE `finished_games` ADD `ai_output_tokens` integer;--> statement-breakpoint
ALTER TABLE `finished_games` ADD `ai_cost` integer;--> statement-breakpoint
ALTER TABLE `finished_games` ADD `ai_simple_took_over` integer;