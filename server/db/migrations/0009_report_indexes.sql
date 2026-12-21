CREATE INDEX IF NOT EXISTS `reports_reporterId_idx` ON `reports` (`reporter_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `reports_targetUserId_idx` ON `reports` (`target_user_id`);
