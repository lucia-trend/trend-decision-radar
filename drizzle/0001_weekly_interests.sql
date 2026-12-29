CREATE TABLE `weekly_interests` (
	`email` text NOT NULL,
	`quote_version` text NOT NULL,
	`consented_at` integer NOT NULL,
	PRIMARY KEY(`email`, `quote_version`)
);
