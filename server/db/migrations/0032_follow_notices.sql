CREATE TABLE `notice_wishes` (
	`notice_id` text NOT NULL,
	`wish_id` integer NOT NULL,
	PRIMARY KEY(`notice_id`, `wish_id`),
	FOREIGN KEY (`notice_id`) REFERENCES `notices`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`wish_id`) REFERENCES `wishes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notice_wishes_wish_idx` ON `notice_wishes` (`wish_id`);--> statement-breakpoint
ALTER TABLE `friend_requests` ADD `mailed_at` integer;--> statement-breakpoint
ALTER TABLE `notices` ADD `mailed_at` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `notice_mail` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `notices_mailed_on` text;--> statement-breakpoint
ALTER TABLE `list_follows` DROP COLUMN `mailed_on`;