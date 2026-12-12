CREATE TABLE `bots` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`tagline` text DEFAULT '' NOT NULL,
	`creator_note` text DEFAULT '' NOT NULL,
	`in_chat_name` text DEFAULT '' NOT NULL,
	`avatar_url` text,
	`tags` text DEFAULT '[]' NOT NULL,
	`visibility` text DEFAULT 'public' NOT NULL,
	`anonymous` integer DEFAULT false NOT NULL,
	`nsfw` integer DEFAULT false NOT NULL,
	`description` text NOT NULL,
	`scenario` text DEFAULT '' NOT NULL,
	`greetings` text DEFAULT '[]' NOT NULL,
	`default_greeting` integer DEFAULT 0 NOT NULL,
	`behavior` text DEFAULT '{}' NOT NULL,
	`custom_instruction` text DEFAULT '' NOT NULL,
	`system_prompt` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bots_slug_unique` ON `bots` (`slug`);--> statement-breakpoint
CREATE INDEX `bots_ownerId_idx` ON `bots` (`owner_id`);--> statement-breakpoint
CREATE INDEX `bots_visibility_idx` ON `bots` (`visibility`);--> statement-breakpoint
CREATE TABLE `lorebooks` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`body` text NOT NULL,
	`tags` text DEFAULT '[]' NOT NULL,
	`visibility` text DEFAULT 'public' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `lorebooks_slug_unique` ON `lorebooks` (`slug`);--> statement-breakpoint
CREATE INDEX `lorebooks_ownerId_idx` ON `lorebooks` (`owner_id`);--> statement-breakpoint
CREATE INDEX `lorebooks_visibility_idx` ON `lorebooks` (`visibility`);