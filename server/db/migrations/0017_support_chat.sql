CREATE TABLE `support_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`sender_id` text NOT NULL,
	`role` text DEFAULT 'user' NOT NULL,
	`content` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `support_requests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sender_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `support_messages_requestId_idx` ON `support_messages` (`request_id`,`created_at`);--> statement-breakpoint
INSERT INTO `support_messages` (`id`, `request_id`, `sender_id`, `role`, `content`, `created_at`)
SELECT lower(hex(randomblob(16))), `id`, `user_id`, 'admin', `admin_reply`, `updated_at`
FROM `support_requests` WHERE trim(`admin_reply`) <> '';--> statement-breakpoint
UPDATE `support_requests` SET `status` = 'open' WHERE `status` NOT IN ('open', 'closed');--> statement-breakpoint
ALTER TABLE `support_requests` DROP COLUMN `category`;--> statement-breakpoint
ALTER TABLE `support_requests` DROP COLUMN `admin_reply`;