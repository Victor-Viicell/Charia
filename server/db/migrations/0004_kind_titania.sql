ALTER TABLE `lorebooks` ADD `creator_note` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `lorebooks` ADD `avatar_url` text;--> statement-breakpoint
ALTER TABLE `lorebooks` ADD `avatar_key` text;--> statement-breakpoint
ALTER TABLE `lorebooks` ADD `languages` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `lorebooks` ADD `anonymous` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `lorebooks` ADD `nsfw` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `lorebooks` ADD `entries` text DEFAULT '[]' NOT NULL;