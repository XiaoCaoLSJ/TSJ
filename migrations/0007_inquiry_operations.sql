ALTER TABLE inquiries ADD COLUMN notification_suppressed INTEGER NOT NULL DEFAULT 0 CHECK(notification_suppressed IN (0, 1));
CREATE INDEX inquiry_history_won ON inquiry_history (inquiry_id, changed_at) WHERE status = 'won';
CREATE INDEX inquiries_email_normalized ON inquiries(lower(email)) WHERE email <> '';
CREATE INDEX inquiries_phone_normalized ON inquiries(replace(replace(replace(replace(replace(phone, '+', ''), ' ', ''), '-', ''), '(', ''), ')', ''));
