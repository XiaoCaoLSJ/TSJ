CREATE TABLE admin_accounts (
    username TEXT PRIMARY KEY CHECK (username IN ('TSJ_DSG', 'TSJ_DSG_2')),
    password_hash TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    revision INTEGER NOT NULL DEFAULT 0
);

INSERT INTO admin_accounts (username, password_hash)
SELECT username, password_hash FROM admin_credentials;
