ALTER TABLE `wishes` ADD `price_cents` integer;--> statement-breakpoint
ALTER TABLE `wishes` ADD `price_currency` text;--> statement-breakpoint
ALTER TABLE `wishes` ADD `price_from_link` integer DEFAULT false NOT NULL;