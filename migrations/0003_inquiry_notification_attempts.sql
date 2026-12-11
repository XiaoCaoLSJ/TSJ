ALTER TABLE inquiries ADD COLUMN notification_attempt INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inquiries ADD COLUMN notification_started_at TEXT;
