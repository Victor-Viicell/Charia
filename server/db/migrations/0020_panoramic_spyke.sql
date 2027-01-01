CREATE TABLE `profile_preferences` (
	`user_id` text PRIMARY KEY NOT NULL,
	`bio` text DEFAULT '' NOT NULL,
	`followed_tags` text DEFAULT '[]' NOT NULL,
	`blocked_tags` text DEFAULT '[]' NOT NULL,
	`default_sort` text DEFAULT 'latest' NOT NULL,
	`preferred_language` text DEFAULT '' NOT NULL,
	`show_nsfw` integer DEFAULT true NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
