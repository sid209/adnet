CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'Advertiser',
  ip TEXT,
  location TEXT,
  device_id TEXT,
  created_at INTEGER,
  last_seen INTEGER,
  balance INTEGER NOT NULL DEFAULT 5000,
  blocked INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS platform_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_accounts_last_seen ON accounts(last_seen);
