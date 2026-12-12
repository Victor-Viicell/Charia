ALTER TABLE `lorebooks` ADD `scan_depth` integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE `lorebooks` ADD `token_budget` integer DEFAULT 512 NOT NULL;--> statement-breakpoint
ALTER TABLE `lorebooks` ADD `recursive` integer DEFAULT false NOT NULL;