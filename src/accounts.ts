/**
 * Accounts, sessions, match history, blocks, and reports.
 *
 * Two implementations of {@link AccountStore}:
 *  - {@link PostgresAccountStore}: production store, backed by the tables in
 *    migrations/001_accounts.sql. Call `await store.init()` once at startup
 *    (idempotent) or apply the migration out of band.
 *  - {@link MemoryAccountStore}: NON-PRODUCTION. In-memory Maps only; data is
 *    lost on restart and is not shared between processes. For local dev and
 *    tests when DATABASE_URL is unset. Guest play never needs an account.
 *
 * Passwords are hashed with scrypt (random per-password salt). Session tokens
 * are random 32-byte values returned to the caller exactly once; only their
 * SHA-256 hash is stored, with a 30-day expiry.
 */
import * as crypto from 'crypto';
import { promisify } from 'util';

export interface Account {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
  /** Freemium entitlement: true hides ad slots for this account. */
  removeAds: boolean;
}

export interface MatchRecord {
  id: string;
  accountId: string;
  won: boolean;
  eliminations: number;
  territories: number;
  players: number;
  endedAt: string;
}

export interface AccountStats {
  games: number;
  wins: number;
  losses: number;
  eliminations: number;
  bestTerritories: number;
}

export type AccountErrorCode =
  | 'invalid_email'
  | 'weak_password'
  | 'invalid_display_name'
  | 'email_taken'
  | 'invalid_credentials'
  | 'not_found';

export class AccountError extends Error {
  readonly code: AccountErrorCode;

  constructor(code: AccountErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'AccountError';
    this.code = code;
    Object.setPrototypeOf(this, AccountError.prototype);
  }
}

export interface AccountStore {
  createAccount(email: string, password: string, displayName: string): Promise<Account>;
  verifyLogin(email: string, password: string): Promise<Account>;
  /** Returns the raw session token; only its SHA-256 hash is stored. 30-day expiry. */
  createSession(accountId: string): Promise<string>;
  getSessionAccount(token: string): Promise<Account | null>;
  deleteSession(token: string): Promise<void>;
  /** Deletes the account and cascades to sessions, matches, blocks, and reports. */
  deleteAccount(accountId: string): Promise<void>;
  recordMatch(
    accountId: string,
    m: { won: boolean; eliminations: number; territories: number; players: number },
  ): Promise<MatchRecord>;
  getStats(accountId: string): Promise<AccountStats>;
  getHistory(accountId: string, limit?: number): Promise<MatchRecord[]>;
  reportUser(reporterId: string, reportedName: string, reason: string): Promise<void>;
  blockUser(accountId: string, blockedName: string): Promise<void>;
  listBlocked(accountId: string): Promise<string[]>;
  /** Set the remove-ads entitlement (purchase fulfilment / dev tools only). */
  setRemoveAds(accountId: string, removeAds: boolean): Promise<Account>;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const MIN_PASSWORD_LENGTH = 10;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_HISTORY_LIMIT = 20;
const MAX_HISTORY_LIMIT = 100;

export function validateEmail(email: string): boolean {
  if (typeof email !== 'string') return false;
  const normalized = normalizeEmail(email);
  if (normalized.length === 0 || normalized.length > 254) return false;
  if (/[\s\x00-\x1f\x7f]/.test(normalized)) return false;
  const at = normalized.lastIndexOf('@');
  if (at <= 0 || at === normalized.length - 1) return false;
  const local = normalized.slice(0, at);
  const domain = normalized.slice(at + 1);
  if (local.length > 64 || local.startsWith('.') || local.endsWith('.')) return false;
  if (local.includes('..') || domain.includes('..')) return false;
  // One @ (lastIndexOf === indexOf), a dotted domain, sane label characters.
  if (normalized.indexOf('@') !== at) return false;
  return /^[^\s@]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(normalized);
}

/** 2-24 chars after trimming; letters, numbers, space, _ - . and parentheses. */
export function validateDisplayName(name: string): boolean {
  if (typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 24) return false;
  return /^[\p{L}\p{N} _\-().]+$/u.test(trimmed);
}

function normalizeEmail(email: string): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function assertValidNewAccount(email: string, password: string, displayName: string): void {
  if (!validateEmail(email)) {
    throw new AccountError('invalid_email', 'Invalid email address');
  }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new AccountError(
      'weak_password',
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    );
  }
  if (!validateDisplayName(displayName)) {
    throw new AccountError('invalid_display_name', 'Invalid display name');
  }
}

/** Blocked/reported names are free-form (may name a guest); just require non-empty. */
function normalizeOtherName(name: string): string {
  const trimmed = typeof name === 'string' ? name.trim().slice(0, 64) : '';
  if (trimmed.length === 0) {
    throw new AccountError('invalid_display_name', 'Name must not be empty');
  }
  return trimmed;
}

function sanitizeCount(value: number, minimum: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return minimum;
  return Math.max(minimum, Math.floor(value));
}

function sanitizeMatch(m: {
  won: boolean;
  eliminations: number;
  territories: number;
  players: number;
}): { won: boolean; eliminations: number; territories: number; players: number } {
  const input = m ?? ({} as typeof m);
  return {
    won: input.won === true,
    eliminations: sanitizeCount(input.eliminations, 0),
    territories: sanitizeCount(input.territories, 0),
    players: sanitizeCount(input.players, 1),
  };
}

function sanitizeLimit(limit?: number): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return DEFAULT_HISTORY_LIMIT;
  return Math.min(MAX_HISTORY_LIMIT, Math.max(1, Math.floor(limit)));
}

// ---------------------------------------------------------------------------
// Password hashing (scrypt)
// ---------------------------------------------------------------------------

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_SALT_BYTES = 16;

const scryptAsync = promisify(crypto.scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: crypto.ScryptOptions,
) => Promise<Buffer>;

/** Format: scrypt$N$r$p$saltB64$hashB64 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(SCRYPT_SALT_BYTES);
  const hash = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return [
    'scrypt',
    String(SCRYPT_N),
    String(SCRYPT_R),
    String(SCRYPT_P),
    salt.toString('base64'),
    hash.toString('base64'),
  ].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  // Bound parameters so a corrupted/hostile stored value cannot force huge work.
  if (!Number.isInteger(N) || N < 1024 || N > 1024 * 1024 || (N & (N - 1)) !== 0) return false;
  if (!Number.isInteger(r) || r < 1 || r > 32) return false;
  if (!Number.isInteger(p) || p < 1 || p > 16) return false;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(parts[4]) || !/^[A-Za-z0-9+/]+={0,2}$/.test(parts[5])) {
    return false;
  }
  const salt = Buffer.from(parts[4], 'base64');
  const expected = Buffer.from(parts[5], 'base64');
  if (salt.length < 8 || salt.length > 64) return false;
  if (expected.length < 16 || expected.length > 128) return false;
  let actual: Buffer;
  try {
    actual = await scryptAsync(password, salt, expected.length, {
      N,
      r,
      p,
      maxmem: 128 * N * r * p + 32 * 1024 * 1024,
    });
  } catch {
    return false;
  }
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

/**
 * A syntactically valid scrypt hash of no real password. Login attempts for
 * unknown emails verify against it so they cost the same work as a wrong
 * password for a real account, reducing timing-based account enumeration.
 */
const DUMMY_PASSWORD_HASH = [
  'scrypt',
  String(SCRYPT_N),
  String(SCRYPT_R),
  String(SCRYPT_P),
  Buffer.alloc(SCRYPT_SALT_BYTES, 1).toString('base64'),
  Buffer.alloc(SCRYPT_KEYLEN, 2).toString('base64'),
].join('$');

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function newSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

// ---------------------------------------------------------------------------
// Memory store (non-production)
// ---------------------------------------------------------------------------

interface MemoryAccount extends Account {
  passwordHash: string;
}

interface MemorySession {
  accountId: string;
  expiresAtMs: number;
}

interface MemoryReport {
  id: string;
  reporterId: string;
  reportedName: string;
  reason: string;
  createdAt: string;
}

/**
 * NON-PRODUCTION in-memory store. Data vanishes on restart and is per-process.
 * Used for local development and tests when DATABASE_URL is not set.
 *
 * Missing-account behavior (kept identical in the Postgres store):
 * getStats/getHistory/listBlocked/recordMatch/createSession/reportUser/
 * blockUser/deleteAccount throw AccountError('not_found'); verifyLogin throws
 * 'invalid_credentials'; getSessionAccount returns null; deleteSession is a
 * no-op for unknown tokens.
 */
export class MemoryAccountStore implements AccountStore {
  private accountsById = new Map<string, MemoryAccount>();
  private idByEmail = new Map<string, string>();
  private sessionsByTokenHash = new Map<string, MemorySession>();
  private matchesByAccount = new Map<string, MatchRecord[]>();
  private blocksByAccount = new Map<string, Set<string>>();
  private reports: MemoryReport[] = [];

  private toAccount(record: MemoryAccount): Account {
    return {
      id: record.id,
      email: record.email,
      displayName: record.displayName,
      createdAt: record.createdAt,
      removeAds: record.removeAds === true,
    };
  }

  private requireAccount(accountId: string): MemoryAccount {
    const account = this.accountsById.get(accountId);
    if (!account) throw new AccountError('not_found', 'Account not found');
    return account;
  }

  async createAccount(email: string, password: string, displayName: string): Promise<Account> {
    assertValidNewAccount(email, password, displayName);
    const normalizedEmail = normalizeEmail(email);
    if (this.idByEmail.has(normalizedEmail)) {
      throw new AccountError('email_taken', 'Email is already registered');
    }
    const passwordHash = await hashPassword(password);
    // Re-check after the await: a concurrent create may have won the race.
    if (this.idByEmail.has(normalizedEmail)) {
      throw new AccountError('email_taken', 'Email is already registered');
    }
    const record: MemoryAccount = {
      id: crypto.randomUUID(),
      email: normalizedEmail,
      displayName: displayName.trim(),
      createdAt: new Date().toISOString(),
      removeAds: false,
      passwordHash,
    };
    this.accountsById.set(record.id, record);
    this.idByEmail.set(normalizedEmail, record.id);
    return this.toAccount(record);
  }

  async verifyLogin(email: string, password: string): Promise<Account> {
    const id = this.idByEmail.get(normalizeEmail(email));
    const record = id ? this.accountsById.get(id) : undefined;
    if (!record) {
      await verifyPassword(typeof password === 'string' ? password : '', DUMMY_PASSWORD_HASH);
      throw new AccountError('invalid_credentials', 'Invalid email or password');
    }
    const ok = await verifyPassword(password, record.passwordHash);
    if (!ok) throw new AccountError('invalid_credentials', 'Invalid email or password');
    return this.toAccount(record);
  }

  async createSession(accountId: string): Promise<string> {
    this.requireAccount(accountId);
    const token = newSessionToken();
    this.sessionsByTokenHash.set(hashSessionToken(token), {
      accountId,
      expiresAtMs: Date.now() + SESSION_TTL_MS,
    });
    return token;
  }

  async getSessionAccount(token: string): Promise<Account | null> {
    if (typeof token !== 'string' || token.length === 0) return null;
    const tokenHash = hashSessionToken(token);
    const session = this.sessionsByTokenHash.get(tokenHash);
    if (!session) return null;
    if (session.expiresAtMs <= Date.now()) {
      this.sessionsByTokenHash.delete(tokenHash);
      return null;
    }
    const record = this.accountsById.get(session.accountId);
    return record ? this.toAccount(record) : null;
  }

  async deleteSession(token: string): Promise<void> {
    if (typeof token !== 'string') return;
    this.sessionsByTokenHash.delete(hashSessionToken(token));
  }

  async deleteAccount(accountId: string): Promise<void> {
    const record = this.requireAccount(accountId);
    this.accountsById.delete(accountId);
    this.idByEmail.delete(record.email);
    for (const [tokenHash, session] of this.sessionsByTokenHash) {
      if (session.accountId === accountId) this.sessionsByTokenHash.delete(tokenHash);
    }
    this.matchesByAccount.delete(accountId);
    this.blocksByAccount.delete(accountId);
    this.reports = this.reports.filter((report) => report.reporterId !== accountId);
  }

  async recordMatch(
    accountId: string,
    m: { won: boolean; eliminations: number; territories: number; players: number },
  ): Promise<MatchRecord> {
    this.requireAccount(accountId);
    const clean = sanitizeMatch(m);
    const record: MatchRecord = {
      id: crypto.randomUUID(),
      accountId,
      ...clean,
      endedAt: new Date().toISOString(),
    };
    const list = this.matchesByAccount.get(accountId) ?? [];
    list.push(record);
    this.matchesByAccount.set(accountId, list);
    return { ...record };
  }

  async getStats(accountId: string): Promise<AccountStats> {
    this.requireAccount(accountId);
    const matches = this.matchesByAccount.get(accountId) ?? [];
    const wins = matches.filter((match) => match.won).length;
    return {
      games: matches.length,
      wins,
      losses: matches.length - wins,
      eliminations: matches.reduce((sum, match) => sum + match.eliminations, 0),
      bestTerritories: matches.reduce((best, match) => Math.max(best, match.territories), 0),
    };
  }

  async getHistory(accountId: string, limit?: number): Promise<MatchRecord[]> {
    this.requireAccount(accountId);
    const matches = this.matchesByAccount.get(accountId) ?? [];
    // Newest first; insertion order breaks same-millisecond ties.
    return matches
      .slice()
      .reverse()
      .slice(0, sanitizeLimit(limit))
      .map((match) => ({ ...match }));
  }

  async reportUser(reporterId: string, reportedName: string, reason: string): Promise<void> {
    this.requireAccount(reporterId);
    this.reports.push({
      id: crypto.randomUUID(),
      reporterId,
      reportedName: normalizeOtherName(reportedName),
      reason: typeof reason === 'string' ? reason.trim().slice(0, 1000) : '',
      createdAt: new Date().toISOString(),
    });
  }

  async blockUser(accountId: string, blockedName: string): Promise<void> {
    this.requireAccount(accountId);
    const name = normalizeOtherName(blockedName);
    const set = this.blocksByAccount.get(accountId) ?? new Set<string>();
    set.add(name);
    this.blocksByAccount.set(accountId, set);
  }

  async listBlocked(accountId: string): Promise<string[]> {
    this.requireAccount(accountId);
    return Array.from(this.blocksByAccount.get(accountId) ?? []).sort();
  }

  async setRemoveAds(accountId: string, removeAds: boolean): Promise<Account> {
    const record = this.requireAccount(accountId);
    record.removeAds = removeAds === true;
    return this.toAccount(record);
  }
}

// ---------------------------------------------------------------------------
// Postgres store (production)
// ---------------------------------------------------------------------------

/**
 * Keep in sync with migrations/001_accounts.sql and 002_remove_ads.sql. Idempotent, so init() is
 * safe to run on every startup; applying the migration out of band also works.
 */
const POSTGRES_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  remove_ads BOOLEAN NOT NULL DEFAULT FALSE
);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS remove_ads BOOLEAN NOT NULL DEFAULT FALSE;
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
CREATE INDEX IF NOT EXISTS matches_account_ended_idx ON matches (account_id, ended_at DESC, seq DESC);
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
`;

function pgErrorCode(err: unknown): string | undefined {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}

/**
 * Production store. `pg` is required lazily in the constructor so importing
 * this module (and running tests / memory mode) never needs the dependency.
 * All queries are parameterized. Missing-account behavior matches
 * {@link MemoryAccountStore}.
 */
export class PostgresAccountStore implements AccountStore {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private pool: any;

  constructor(connectionString: string) {
    // Lazy require: memory mode and tests must not need `pg` installed.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Pool } = require('pg');
    this.pool = new Pool({ connectionString });
  }

  /** Create tables/indexes if missing (equivalent to migrations 001 + 002). */
  async init(): Promise<void> {
    await this.pool.query(POSTGRES_SCHEMA_SQL);
  }

  /** Close the connection pool (shutdown/tests). Not part of AccountStore. */
  async close(): Promise<void> {
    await this.pool.end();
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private rowToAccount(row: any): Account {
    return {
      id: String(row.id),
      email: String(row.email),
      displayName: String(row.display_name),
      createdAt: toIsoString(row.created_at),
      removeAds: row.remove_ads === true,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private rowToMatch(row: any): MatchRecord {
    return {
      id: String(row.id),
      accountId: String(row.account_id),
      won: row.won === true,
      eliminations: Number(row.eliminations),
      territories: Number(row.territories),
      players: Number(row.players),
      endedAt: toIsoString(row.ended_at),
    };
  }

  private async requireAccountExists(accountId: string): Promise<void> {
    const result = await this.pool.query('SELECT 1 FROM accounts WHERE id = $1', [accountId]);
    if (result.rowCount === 0) throw new AccountError('not_found', 'Account not found');
  }

  async createAccount(email: string, password: string, displayName: string): Promise<Account> {
    assertValidNewAccount(email, password, displayName);
    const normalizedEmail = normalizeEmail(email);
    const existing = await this.pool.query('SELECT 1 FROM accounts WHERE email = $1', [
      normalizedEmail,
    ]);
    if (existing.rowCount > 0) {
      throw new AccountError('email_taken', 'Email is already registered');
    }
    const passwordHash = await hashPassword(password);
    try {
      const result = await this.pool.query(
        `INSERT INTO accounts (id, email, password_hash, display_name)
         VALUES ($1, $2, $3, $4)
         RETURNING id, email, display_name, created_at, remove_ads`,
        [crypto.randomUUID(), normalizedEmail, passwordHash, displayName.trim()],
      );
      return this.rowToAccount(result.rows[0]);
    } catch (err) {
      if (pgErrorCode(err) === '23505') {
        throw new AccountError('email_taken', 'Email is already registered');
      }
      throw err;
    }
  }

  async verifyLogin(email: string, password: string): Promise<Account> {
    const result = await this.pool.query(
      `SELECT id, email, display_name, password_hash, created_at, remove_ads
       FROM accounts WHERE email = $1`,
      [normalizeEmail(email)],
    );
    if (result.rowCount === 0) {
      await verifyPassword(typeof password === 'string' ? password : '', DUMMY_PASSWORD_HASH);
      throw new AccountError('invalid_credentials', 'Invalid email or password');
    }
    const row = result.rows[0];
    const ok = await verifyPassword(password, String(row.password_hash));
    if (!ok) throw new AccountError('invalid_credentials', 'Invalid email or password');
    return this.rowToAccount(row);
  }

  async createSession(accountId: string): Promise<string> {
    await this.requireAccountExists(accountId);
    const token = newSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    try {
      await this.pool.query(
        'INSERT INTO sessions (token_hash, account_id, expires_at) VALUES ($1, $2, $3)',
        [hashSessionToken(token), accountId, expiresAt],
      );
    } catch (err) {
      if (pgErrorCode(err) === '23503') {
        throw new AccountError('not_found', 'Account not found');
      }
      throw err;
    }
    return token;
  }

  async getSessionAccount(token: string): Promise<Account | null> {
    if (typeof token !== 'string' || token.length === 0) return null;
    const tokenHash = hashSessionToken(token);
    const result = await this.pool.query(
      `SELECT a.id, a.email, a.display_name, a.created_at, a.remove_ads
       FROM sessions s
       JOIN accounts a ON a.id = s.account_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [tokenHash],
    );
    if (result.rowCount === 0) {
      // Opportunistically drop the row if it exists but has expired.
      await this.pool.query(
        'DELETE FROM sessions WHERE token_hash = $1 AND expires_at <= now()',
        [tokenHash],
      );
      return null;
    }
    return this.rowToAccount(result.rows[0]);
  }

  async deleteSession(token: string): Promise<void> {
    if (typeof token !== 'string') return;
    await this.pool.query('DELETE FROM sessions WHERE token_hash = $1', [
      hashSessionToken(token),
    ]);
  }

  async deleteAccount(accountId: string): Promise<void> {
    // ON DELETE CASCADE removes sessions, matches, blocks, and own reports.
    const result = await this.pool.query('DELETE FROM accounts WHERE id = $1', [accountId]);
    if (result.rowCount === 0) throw new AccountError('not_found', 'Account not found');
  }

  async recordMatch(
    accountId: string,
    m: { won: boolean; eliminations: number; territories: number; players: number },
  ): Promise<MatchRecord> {
    await this.requireAccountExists(accountId);
    const clean = sanitizeMatch(m);
    try {
      const result = await this.pool.query(
        `INSERT INTO matches (id, account_id, won, eliminations, territories, players)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, account_id, won, eliminations, territories, players, ended_at`,
        [
          crypto.randomUUID(),
          accountId,
          clean.won,
          clean.eliminations,
          clean.territories,
          clean.players,
        ],
      );
      return this.rowToMatch(result.rows[0]);
    } catch (err) {
      if (pgErrorCode(err) === '23503') {
        throw new AccountError('not_found', 'Account not found');
      }
      throw err;
    }
  }

  async getStats(accountId: string): Promise<AccountStats> {
    await this.requireAccountExists(accountId);
    const result = await this.pool.query(
      `SELECT
         COUNT(*)::int AS games,
         COUNT(*) FILTER (WHERE won)::int AS wins,
         COALESCE(SUM(eliminations), 0)::int AS eliminations,
         COALESCE(MAX(territories), 0)::int AS best_territories
       FROM matches WHERE account_id = $1`,
      [accountId],
    );
    const row = result.rows[0];
    const games = Number(row.games);
    const wins = Number(row.wins);
    return {
      games,
      wins,
      losses: games - wins,
      eliminations: Number(row.eliminations),
      bestTerritories: Number(row.best_territories),
    };
  }

  async getHistory(accountId: string, limit?: number): Promise<MatchRecord[]> {
    await this.requireAccountExists(accountId);
    const result = await this.pool.query(
      `SELECT id, account_id, won, eliminations, territories, players, ended_at
       FROM matches
       WHERE account_id = $1
       ORDER BY ended_at DESC, seq DESC
       LIMIT $2`,
      [accountId, sanitizeLimit(limit)],
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return result.rows.map((row: any) => this.rowToMatch(row));
  }

  async reportUser(reporterId: string, reportedName: string, reason: string): Promise<void> {
    await this.requireAccountExists(reporterId);
    const name = normalizeOtherName(reportedName);
    try {
      await this.pool.query(
        'INSERT INTO reports (id, reporter_id, reported_name, reason) VALUES ($1, $2, $3, $4)',
        [
          crypto.randomUUID(),
          reporterId,
          name,
          typeof reason === 'string' ? reason.trim().slice(0, 1000) : '',
        ],
      );
    } catch (err) {
      if (pgErrorCode(err) === '23503') {
        throw new AccountError('not_found', 'Account not found');
      }
      throw err;
    }
  }

  async blockUser(accountId: string, blockedName: string): Promise<void> {
    await this.requireAccountExists(accountId);
    const name = normalizeOtherName(blockedName);
    try {
      await this.pool.query(
        `INSERT INTO blocks (account_id, blocked_name) VALUES ($1, $2)
         ON CONFLICT (account_id, blocked_name) DO NOTHING`,
        [accountId, name],
      );
    } catch (err) {
      if (pgErrorCode(err) === '23503') {
        throw new AccountError('not_found', 'Account not found');
      }
      throw err;
    }
  }

  async listBlocked(accountId: string): Promise<string[]> {
    await this.requireAccountExists(accountId);
    const result = await this.pool.query(
      'SELECT blocked_name FROM blocks WHERE account_id = $1 ORDER BY blocked_name ASC',
      [accountId],
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return result.rows.map((row: any) => String(row.blocked_name));
  }

  async setRemoveAds(accountId: string, removeAds: boolean): Promise<Account> {
    const result = await this.pool.query(
      `UPDATE accounts SET remove_ads = $2 WHERE id = $1
       RETURNING id, email, display_name, created_at, remove_ads`,
      [accountId, removeAds === true],
    );
    if (result.rowCount === 0) throw new AccountError('not_found', 'Account not found');
    return this.rowToAccount(result.rows[0]);
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * DATABASE_URL set -> Postgres store (production: true); the caller should
 * `await (store as PostgresAccountStore).init()` at startup.
 * Otherwise -> in-memory store (production: false, non-production).
 */
export function createAccountStore(
  env: NodeJS.ProcessEnv = process.env,
): { store: AccountStore; production: boolean } {
  const databaseUrl = typeof env.DATABASE_URL === 'string' ? env.DATABASE_URL.trim() : '';
  if (databaseUrl.length > 0) {
    return { store: new PostgresAccountStore(databaseUrl), production: true };
  }
  return { store: new MemoryAccountStore(), production: false };
}
