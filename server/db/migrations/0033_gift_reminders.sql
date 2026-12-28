ALTER TABLE `notices` ADD `received_id` text REFERENCES received(id) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `received` ADD `reminded_for` text;