CREATE TABLE `received` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`wish_id` integer,
	`title` text NOT NULL,
	`from_user_id` integer,
	`from_name` text,
	`quantity` integer DEFAULT 1 NOT NULL,
	`received_on` text,
	`use_by` text,
	`used_at` integer,
	`by_date` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`wish_id`) REFERENCES `wishes`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`from_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "received_quantity_check" CHECK("received"."quantity" >= 1)
);
--> statement-breakpoint
CREATE INDEX `received_user_idx` ON `received` (`user_id`);--> statement-breakpoint
CREATE INDEX `received_wish_idx` ON `received` (`wish_id`);--> statement-breakpoint
ALTER TABLE `purchases` ADD `give_on` text;--> statement-breakpoint
ALTER TABLE `purchases` ADD `given_quantity` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `purchases_give_on_idx` ON `purchases` (`give_on`);
--> statement-breakpoint
-- An owner's tick on their own wish said "I have this". It is now something they got, without a
-- giver or a day: nobody was ever asked for those. A tick from before the wish was theirs as
-- well is a real gift to the other owners, and stays one.
INSERT INTO `received` (`id`, `user_id`, `wish_id`, `title`, `quantity`, `created_at`)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(6))), p.`user_id`, p.`wish_id`, w.`title`, p.`quantity`, p.`created_at` FROM `purchases` p
JOIN `wishes` w ON w.`id` = p.`wish_id`
JOIN `wish_owners` o ON o.`wish_id` = p.`wish_id` AND o.`user_id` = p.`user_id`
WHERE p.`created_at` >= o.`added_at`;
--> statement-breakpoint
DELETE FROM `purchases` WHERE EXISTS (
  SELECT 1 FROM `wish_owners` o
  WHERE o.`wish_id` = `purchases`.`wish_id` AND o.`user_id` = `purchases`.`user_id` AND `purchases`.`created_at` >= o.`added_at`
);
