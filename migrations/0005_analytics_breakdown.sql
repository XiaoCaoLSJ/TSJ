ALTER TABLE analytics_daily ADD COLUMN whatsapp_clicks INTEGER NOT NULL DEFAULT 0;

CREATE TABLE analytics_breakdown (
    dimension TEXT NOT NULL,
    day TEXT NOT NULL,
    region TEXT NOT NULL,
    bucket TEXT NOT NULL,
    views INTEGER NOT NULL DEFAULT 0,
    quote_clicks INTEGER NOT NULL DEFAULT 0,
    quote_submissions INTEGER NOT NULL DEFAULT 0,
    whatsapp_clicks INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (dimension, day, region, bucket)
) WITHOUT ROWID;

ALTER TABLE analytics_settings ADD COLUMN breakdown_started_on TEXT;
UPDATE analytics_settings SET breakdown_started_on = date('now', '+8 hours') WHERE id = 1;
