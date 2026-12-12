CREATE TABLE analytics_unique_visits (
    day TEXT NOT NULL,
    region TEXT NOT NULL,
    visitor TEXT NOT NULL,
    PRIMARY KEY (day, region, visitor)
) WITHOUT ROWID;

ALTER TABLE analytics_settings ADD COLUMN unique_started_on TEXT;
UPDATE analytics_settings SET unique_started_on = date('now', '+8 hours') WHERE id = 1;
