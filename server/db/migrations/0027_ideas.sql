CREATE TABLE `ideas` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`list_id` integer NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`urls` text,
	`image_file` text,
	`image_from_link` integer DEFAULT false NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`price_cents` integer,
	`price_currency` text,
	`price_from_link` integer DEFAULT false NOT NULL,
	`giving` integer DEFAULT false NOT NULL,
	`in_hand` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`list_id`) REFERENCES `lists`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ideas_quantity_check" CHECK("ideas"."quantity" >= 1)
);
--> statement-breakpoint
CREATE INDEX `ideas_user_list_idx` ON `ideas` (`user_id`,`list_id`);--> statement-breakpoint
CREATE INDEX `ideas_list_idx` ON `ideas` (`list_id`);--> statement-breakpoint
CREATE INDEX `ideas_image_idx` ON `ideas` (`image_file`);