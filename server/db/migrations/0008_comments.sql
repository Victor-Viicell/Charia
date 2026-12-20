CREATE TABLE IF NOT EXISTS `comment_votes` (
	`id` text PRIMARY KEY NOT NULL,
	`comment_id` text NOT NULL,
	`user_id` text NOT NULL,
	`value` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`comment_id`) REFERENCES `comments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `comment_votes_comment_user_idx` ON `comment_votes` (`comment_id`,`user_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `comment_votes_commentId_idx` ON `comment_votes` (`comment_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `comments_parentId_idx` ON `comments` (`parent_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `comments_userId_idx` ON `comments` (`user_id`);
