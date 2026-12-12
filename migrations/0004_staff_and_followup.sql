CREATE TABLE admin_credentials (
    username TEXT PRIMARY KEY CHECK (username = 'TSJ_DSG_2'),
    password_hash TEXT NOT NULL
);

ALTER TABLE inquiries ADD COLUMN followup_at TEXT NOT NULL DEFAULT '';
ALTER TABLE inquiries ADD COLUMN updated_by TEXT NOT NULL DEFAULT '';

CREATE INDEX inquiries_followup ON inquiries(followup_at) WHERE followup_at <> '' AND status NOT IN ('won', 'closed');

CREATE TABLE inquiry_history (
    inquiry_id TEXT NOT NULL REFERENCES inquiries(id),
    revision INTEGER NOT NULL,
    actor TEXT NOT NULL,
    changed_at TEXT NOT NULL,
    status TEXT NOT NULL,
    note TEXT NOT NULL,
    followup_at TEXT NOT NULL,
    PRIMARY KEY (inquiry_id, revision)
) WITHOUT ROWID;

CREATE TRIGGER save_inquiry_history AFTER UPDATE OF revision ON inquiries
WHEN NEW.revision > OLD.revision AND NEW.updated_by <> ''
BEGIN
    INSERT INTO inquiry_history (inquiry_id, revision, actor, changed_at, status, note, followup_at)
    VALUES (NEW.id, NEW.revision, NEW.updated_by, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
        NEW.status, NEW.note, NEW.followup_at);
END;
