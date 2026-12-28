ALTER TABLE `purchases` ADD `gone_told_at` integer;--> statement-breakpoint
ALTER TABLE `received` ADD `twin` text;--> statement-breakpoint
-- Nothing from before this version is mailed or told: only what is new from here on.
UPDATE `notices` SET `mailed_at` = CAST(unixepoch('subsec') * 1000 AS integer) WHERE `mailed_at` IS NULL;--> statement-breakpoint
UPDATE `friend_requests` SET `mailed_at` = CAST(unixepoch('subsec') * 1000 AS integer) WHERE `mailed_at` IS NULL;--> statement-breakpoint
UPDATE `users` SET `changelog_mailed_to` = '1.12.0' WHERE `changelog_mailed_to` IS NOT NULL;--> statement-breakpoint
UPDATE `received` SET `reminded_for` = `use_by` WHERE `use_by` <= date('now', '+1 month');--> statement-breakpoint
UPDATE `purchases` SET `gone_told_at` = CAST(unixepoch('subsec') * 1000 AS integer) WHERE `wish_id` IN (
	SELECT `list_wishes`.`wish_id` FROM `list_wishes`
	JOIN `lists` ON `lists`.`id` = `list_wishes`.`list_id`
	JOIN `wishes` ON `wishes`.`id` = `list_wishes`.`wish_id`
	WHERE `list_wishes`.`removed_at` IS NOT NULL OR `lists`.`deleted_at` IS NOT NULL OR `wishes`.`deleted_at` IS NOT NULL
);--> statement-breakpoint
DELETE FROM `notices` WHERE `kind` IN ('wish_unlinked', 'list_removed', 'santa_removed');--> statement-breakpoint
-- The owners of a joint wish got it together. Where each wrote it down, the first of one is the first of the other.
UPDATE `received` SET `twin` = coalesce(`wish_id`, `id`) || '-' || (
	SELECT count(*) FROM `received` AS `earlier`
	WHERE `earlier`.`user_id` = `received`.`user_id` AND `earlier`.`wish_id` = `received`.`wish_id`
	AND (`earlier`.`created_at`, `earlier`.`rowid`) <= (`received`.`created_at`, `received`.`rowid`)
);--> statement-breakpoint
-- Where only some of them did, the others get the same, except someone who gives it.
INSERT INTO `received` (`id`, `user_id`, `wish_id`, `title`, `from_user_id`, `from_name`, `quantity`, `received_on`, `use_by`, `used_at`, `reminded_for`, `by_date`, `twin`, `created_at`)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-a' || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
	`other`.`user_id`, `r`.`wish_id`, `r`.`title`, `r`.`from_user_id`, `r`.`from_name`, `r`.`quantity`, `r`.`received_on`, `r`.`use_by`, `r`.`used_at`, `r`.`reminded_for`, `r`.`by_date`, `r`.`twin`, `r`.`created_at`
FROM `received` AS `r`
JOIN `wish_owners` AS `other` ON `other`.`wish_id` = `r`.`wish_id`
WHERE `r`.`user_id` = (
	SELECT min(`one`.`user_id`) FROM `received` AS `one`
	JOIN `wish_owners` AS `o` ON `o`.`wish_id` = `one`.`wish_id` AND `o`.`user_id` = `one`.`user_id`
	WHERE `one`.`wish_id` = `r`.`wish_id`
)
AND `other`.`user_id` IS NOT `r`.`from_user_id`
AND NOT EXISTS (SELECT 1 FROM `purchases` AS `gives` WHERE `gives`.`wish_id` = `r`.`wish_id` AND `gives`.`user_id` = `other`.`user_id`)
AND NOT EXISTS (SELECT 1 FROM `received` AS `have` WHERE `have`.`wish_id` = `r`.`wish_id` AND `have`.`user_id` = `other`.`user_id`);
