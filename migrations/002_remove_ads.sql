-- 002_remove_ads.sql
-- Freemium remove-ads entitlement. Free play may show ads in the lobby /
-- between matches (never in a live match) once ADS_ENABLED is turned on;
-- accounts with remove_ads = TRUE never see ad slots. No purchase flow is
-- live yet; this column is set only by future purchase fulfilment (or the
-- local dev-tools endpoint, which is disabled in production).
-- Idempotent so it can be re-applied safely. PostgresAccountStore.init()
-- in src/accounts.ts runs the equivalent DDL; keep the two in sync.

BEGIN;

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS remove_ads BOOLEAN NOT NULL DEFAULT FALSE;

COMMIT;
