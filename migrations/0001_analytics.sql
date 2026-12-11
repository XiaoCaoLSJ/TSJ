CREATE TABLE analytics_daily (
    day TEXT NOT NULL,
    region TEXT NOT NULL,
    views INTEGER NOT NULL DEFAULT 0,
    quote_clicks INTEGER NOT NULL DEFAULT 0,
    quote_submissions INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, region)
) WITHOUT ROWID;

CREATE INDEX analytics_region_day ON analytics_daily (region, day);

CREATE TABLE analytics_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    started_on TEXT NOT NULL
);

INSERT INTO analytics_settings (id, started_on) VALUES (1, date('now', '+8 hours'));
