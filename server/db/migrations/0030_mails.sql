CREATE TABLE `list_follows` (
	`user_id` integer NOT NULL,
	`list_id` integer NOT NULL,
	`mailed_until` integer NOT NULL,
	`mailed_on` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `list_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`list_id`) REFERENCES `lists`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `list_follows_list_idx` ON `list_follows` (`list_id`);--> statement-breakpoint
ALTER TABLE `users` ADD `locale` text DEFAULT 'nl' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `email_confirmed_at` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `holiday_mail` text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `holiday_mailed_on` text;--> statement-breakpoint
-- Whoever has an account by now gets the yearly reminder until they say no; a new account only
-- when it asks for it.
UPDATE `users` SET `holiday_mail` = 'before';
