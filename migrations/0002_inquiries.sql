CREATE TABLE inquiries (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT '',
    interest TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL,
    page TEXT NOT NULL,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'quoted', 'won', 'closed')),
    note TEXT NOT NULL DEFAULT '',
    notification TEXT NOT NULL DEFAULT 'pending' CHECK (notification IN ('pending', 'accepted', 'failed')),
    revision INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX inquiries_status_created ON inquiries(status, created_at DESC);
CREATE INDEX inquiries_created ON inquiries(created_at DESC);
