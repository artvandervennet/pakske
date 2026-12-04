CREATE TABLE `list_sections` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`list_id` integer NOT NULL,
	`title` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`folded` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`list_id`) REFERENCES `lists`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `list_sections_list_idx` ON `list_sections` (`list_id`);--> statement-breakpoint
-- drizzle-kit leaves the "on delete" out of a reference it adds with a column. Without it a
-- group that a wish still points at, also one taken off the list, could not be deleted.
ALTER TABLE `list_wishes` ADD `section_id` integer REFERENCES `list_sections`(`id`) ON DELETE set null;