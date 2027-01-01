CREATE TABLE `persona_defaults` (
	`user_id` text PRIMARY KEY NOT NULL,
	`behavior` text DEFAULT '{}' NOT NULL,
	`custom_instruction` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
