-- Wishes wall schema (Cloudflare D1 / SQLite)
-- Apply with:
--   npx wrangler d1 execute hussien-gomana-wishes --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS wishes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  recipient  TEXT    NOT NULL CHECK (recipient IN ('groom', 'bride', 'both')),
  message    TEXT    NOT NULL CHECK (length(message) BETWEEN 1 AND 300),
  created_at INTEGER NOT NULL,             -- unix time in milliseconds
  hidden     INTEGER NOT NULL DEFAULT 0,   -- 1 = hidden by the couple
  ip_hash    TEXT                          -- salted hash, never the raw IP
);

CREATE INDEX IF NOT EXISTS idx_wishes_visible ON wishes (hidden, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wishes_ip      ON wishes (ip_hash, created_at);

-- Sliding-window rate limiting (posting + admin login attempts)
CREATE TABLE IF NOT EXISTS rate_events (
  bucket     TEXT    NOT NULL,             -- e.g. "post:<ip_hash>" or "admin:<ip_hash>"
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_bucket ON rate_events (bucket, created_at);
