-- 001_accounts.sql
-- Accounts, sessions, match history, reports, and blocks for Fog of War.
-- Idempotent (IF NOT EXISTS throughout) so it can be re-applied safely.
-- PostgresAccountStore.init() in src/accounts.ts runs the equivalent DDL;
-- keep the two in sync.
--
-- Notes:
--  * accounts.email is stored normalized (trimmed, lowercased) by the app and
--    is unique.
--  * sessions stores only the SHA-256 hash of the session token, never the
--    raw token; expires_at is 30 days after creation.
--  * Deleting an account cascades to its sessions, matches, blocks, and the
--    reports it filed.
--  * matches.seq gives a stable newest-first ordering for history when two
--    matches share an ended_at timestamp.

BEGIN;

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_account_id_idx ON sessions (account_id);
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  seq BIGSERIAL NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  won BOOLEAN NOT NULL,
  eliminations INTEGER NOT NULL DEFAULT 0 CHECK (eliminations >= 0),
  territories INTEGER NOT NULL DEFAULT 0 CHECK (territories >= 0),
  players INTEGER NOT NULL DEFAULT 1 CHECK (players >= 1),
  ended_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS matches_account_ended_idx
  ON matches (account_id, ended_at DESC, seq DESC);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  reported_name TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reports_reporter_id_idx ON reports (reporter_id);
CREATE INDEX IF NOT EXISTS reports_reported_name_idx ON reports (reported_name);

CREATE TABLE IF NOT EXISTS blocks (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  blocked_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, blocked_name)
);

COMMIT;
