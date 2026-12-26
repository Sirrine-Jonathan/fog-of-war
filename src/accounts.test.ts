import {
  AccountError,
  MemoryAccountStore,
  createAccountStore,
  hashPassword,
  validateDisplayName,
  validateEmail,
  verifyPassword,
} from './accounts';

const PASSWORD = 'correct horse battery';

async function expectCode(promise: Promise<unknown>, code: string): Promise<void> {
  await expect(promise).rejects.toBeInstanceOf(AccountError);
  await expect(promise).rejects.toMatchObject({ code });
}

describe('hashPassword / verifyPassword', () => {
  it('produces scrypt$N$r$p$saltB64$hashB64 and verifies', async () => {
    const stored = await hashPassword(PASSWORD);
    expect(stored).toMatch(/^scrypt\$16384\$8\$1\$[A-Za-z0-9+/]+={0,2}\$[A-Za-z0-9+/]+={0,2}$/);
    await expect(verifyPassword(PASSWORD, stored)).resolves.toBe(true);
  });

  it('rejects a wrong password', async () => {
    const stored = await hashPassword(PASSWORD);
    await expect(verifyPassword('wrong password here', stored)).resolves.toBe(false);
  });

  it('uses a random salt (same password hashes differ)', async () => {
    const [a, b] = await Promise.all([hashPassword(PASSWORD), hashPassword(PASSWORD)]);
    expect(a).not.toBe(b);
    await expect(verifyPassword(PASSWORD, a)).resolves.toBe(true);
    await expect(verifyPassword(PASSWORD, b)).resolves.toBe(true);
  });

  it('returns false for malformed stored hashes', async () => {
    await expect(verifyPassword(PASSWORD, '')).resolves.toBe(false);
    await expect(verifyPassword(PASSWORD, 'not-a-hash')).resolves.toBe(false);
    await expect(verifyPassword(PASSWORD, 'scrypt$3$8$1$AAAA$AAAA')).resolves.toBe(false);
    await expect(verifyPassword(PASSWORD, 'bcrypt$16384$8$1$AAAA$AAAA')).resolves.toBe(false);
  });
});

describe('validation', () => {
  it('validateEmail accepts normal addresses and rejects junk', () => {
    expect(validateEmail('player@example.com')).toBe(true);
    expect(validateEmail('  Player.Name+tag@sub.example.co  ')).toBe(true);
    expect(validateEmail('')).toBe(false);
    expect(validateEmail('no-at-sign')).toBe(false);
    expect(validateEmail('two@@example.com')).toBe(false);
    expect(validateEmail('@example.com')).toBe(false);
    expect(validateEmail('player@')).toBe(false);
    expect(validateEmail('player@localhost')).toBe(false);
    expect(validateEmail('play er@example.com')).toBe(false);
    expect(validateEmail('.player@example.com')).toBe(false);
  });

  it('validateDisplayName enforces 2-24 chars and the allowed charset', () => {
    expect(validateDisplayName('Ace')).toBe(true);
    expect(validateDisplayName('Ace (Pro)')).toBe(true);
    expect(validateDisplayName('a_b-c.d e')).toBe(true);
    expect(validateDisplayName('Zoë')).toBe(true);
    expect(validateDisplayName('ab')).toBe(true);
    expect(validateDisplayName('a'.repeat(24))).toBe(true);
    expect(validateDisplayName('a')).toBe(false);
    expect(validateDisplayName('a'.repeat(25))).toBe(false);
    expect(validateDisplayName('   ')).toBe(false);
    expect(validateDisplayName('bad!name')).toBe(false);
    expect(validateDisplayName('emoji 😀')).toBe(false);
  });
});

describe('MemoryAccountStore accounts and login', () => {
  it('creates an account (normalized email, trimmed name) and logs in', async () => {
    const store = new MemoryAccountStore();
    const account = await store.createAccount('  Player@Example.COM ', PASSWORD, '  Ace (Pro)  ');
    expect(account.email).toBe('player@example.com');
    expect(account.displayName).toBe('Ace (Pro)');
    expect(account.id).toBeTruthy();
    expect(Number.isNaN(Date.parse(account.createdAt))).toBe(false);
    expect(account).not.toHaveProperty('passwordHash');

    const loggedIn = await store.verifyLogin('PLAYER@example.com', PASSWORD);
    expect(loggedIn).toEqual(account);
  });

  it('rejects duplicate emails, case-insensitively', async () => {
    const store = new MemoryAccountStore();
    await store.createAccount('player@example.com', PASSWORD, 'Ace');
    await expectCode(
      store.createAccount('Player@EXAMPLE.com', PASSWORD, 'Other'),
      'email_taken',
    );
  });

  it('rejects weak passwords, invalid emails, and invalid display names', async () => {
    const store = new MemoryAccountStore();
    await expectCode(store.createAccount('a@example.com', 'short', 'Ace'), 'weak_password');
    await expectCode(store.createAccount('not-an-email', PASSWORD, 'Ace'), 'invalid_email');
    await expectCode(
      store.createAccount('a@example.com', PASSWORD, 'x'),
      'invalid_display_name',
    );
    await expectCode(
      store.createAccount('a@example.com', PASSWORD, 'bad!name'),
      'invalid_display_name',
    );
  });

  it('wrong password and unknown email both give generic invalid_credentials', async () => {
    const store = new MemoryAccountStore();
    await store.createAccount('player@example.com', PASSWORD, 'Ace');
    await expectCode(
      store.verifyLogin('player@example.com', 'wrong password here'),
      'invalid_credentials',
    );
    await expectCode(
      store.verifyLogin('nobody@example.com', PASSWORD),
      'invalid_credentials',
    );
  });
});

describe('MemoryAccountStore sessions', () => {
  it('creates, resolves, and deletes a session', async () => {
    const store = new MemoryAccountStore();
    const account = await store.createAccount('player@example.com', PASSWORD, 'Ace');

    const token = await store.createSession(account.id);
    expect(typeof token).toBe('string');
    expect(token.length).toBeGreaterThanOrEqual(32);

    await expect(store.getSessionAccount(token)).resolves.toEqual(account);
    await expect(store.getSessionAccount('not-a-real-token')).resolves.toBeNull();
    await expect(store.getSessionAccount('')).resolves.toBeNull();

    await store.deleteSession(token);
    await expect(store.getSessionAccount(token)).resolves.toBeNull();
    // Deleting an unknown session is a no-op.
    await expect(store.deleteSession(token)).resolves.toBeUndefined();
  });

  it('expires sessions after 30 days', async () => {
    const store = new MemoryAccountStore();
    const account = await store.createAccount('player@example.com', PASSWORD, 'Ace');
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
      const token = await store.createSession(account.id);
      jest.setSystemTime(new Date('2026-01-30T00:00:00Z'));
      await expect(store.getSessionAccount(token)).resolves.toEqual(account);
      jest.setSystemTime(new Date('2026-02-01T00:00:01Z'));
      await expect(store.getSessionAccount(token)).resolves.toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('createSession for a missing account throws not_found', async () => {
    const store = new MemoryAccountStore();
    await expectCode(store.createSession('missing-id'), 'not_found');
  });
});

describe('MemoryAccountStore deleteAccount cascade', () => {
  it('removes sessions, matches, blocks, and frees the email', async () => {
    const store = new MemoryAccountStore();
    const account = await store.createAccount('player@example.com', PASSWORD, 'Ace');
    const token = await store.createSession(account.id);
    await store.recordMatch(account.id, {
      won: true,
      eliminations: 3,
      territories: 40,
      players: 8,
    });
    await store.blockUser(account.id, 'Rival');
    await store.reportUser(account.id, 'Rival', 'spam');

    await store.deleteAccount(account.id);

    await expect(store.getSessionAccount(token)).resolves.toBeNull();
    await expectCode(store.verifyLogin('player@example.com', PASSWORD), 'invalid_credentials');
    // Defined behavior: stats/history/blocks for a deleted account are not_found.
    await expectCode(store.getStats(account.id), 'not_found');
    await expectCode(store.getHistory(account.id), 'not_found');
    await expectCode(store.listBlocked(account.id), 'not_found');
    await expectCode(store.deleteAccount(account.id), 'not_found');

    // The email can be registered again, with fresh zeroed stats.
    const recreated = await store.createAccount('player@example.com', PASSWORD, 'Ace');
    expect(recreated.id).not.toBe(account.id);
    await expect(store.getStats(recreated.id)).resolves.toEqual({
      games: 0,
      wins: 0,
      losses: 0,
      eliminations: 0,
      bestTerritories: 0,
    });
  });
});

describe('MemoryAccountStore matches, stats, and history', () => {
  it('records matches and aggregates stats; history is newest first with limit', async () => {
    const store = new MemoryAccountStore();
    const account = await store.createAccount('player@example.com', PASSWORD, 'Ace');

    await expect(store.getStats(account.id)).resolves.toEqual({
      games: 0,
      wins: 0,
      losses: 0,
      eliminations: 0,
      bestTerritories: 0,
    });
    await expect(store.getHistory(account.id)).resolves.toEqual([]);

    const first = await store.recordMatch(account.id, {
      won: true,
      eliminations: 5,
      territories: 60,
      players: 8,
    });
    await store.recordMatch(account.id, {
      won: false,
      eliminations: 2,
      territories: 25,
      players: 8,
    });
    const third = await store.recordMatch(account.id, {
      won: true,
      eliminations: 7,
      territories: 45,
      players: 6,
    });
    expect(first.accountId).toBe(account.id);
    expect(Number.isNaN(Date.parse(first.endedAt))).toBe(false);

    await expect(store.getStats(account.id)).resolves.toEqual({
      games: 3,
      wins: 2,
      losses: 1,
      eliminations: 14,
      bestTerritories: 60,
    });

    const history = await store.getHistory(account.id);
    expect(history.map((match) => match.id)).toEqual([
      third.id,
      history[1].id,
      first.id,
    ]);
    expect(history[0]).toMatchObject({ won: true, eliminations: 7, players: 6 });

    const limited = await store.getHistory(account.id, 2);
    expect(limited).toHaveLength(2);
    expect(limited[0].id).toBe(third.id);
  });

  it('recordMatch/getStats/getHistory for a missing account throw not_found', async () => {
    const store = new MemoryAccountStore();
    await expectCode(
      store.recordMatch('missing-id', { won: true, eliminations: 0, territories: 0, players: 2 }),
      'not_found',
    );
    await expectCode(store.getStats('missing-id'), 'not_found');
    await expectCode(store.getHistory('missing-id'), 'not_found');
  });
});

describe('MemoryAccountStore blocks and reports', () => {
  it('blocks (deduped, sorted), lists, and reports', async () => {
    const store = new MemoryAccountStore();
    const account = await store.createAccount('player@example.com', PASSWORD, 'Ace');

    await expect(store.listBlocked(account.id)).resolves.toEqual([]);
    await store.blockUser(account.id, 'Zed');
    await store.blockUser(account.id, '  Alpha  ');
    await store.blockUser(account.id, 'Zed');
    await expect(store.listBlocked(account.id)).resolves.toEqual(['Alpha', 'Zed']);

    await expect(store.reportUser(account.id, 'Zed', 'cheating')).resolves.toBeUndefined();
  });

  it('rejects empty names and missing accounts', async () => {
    const store = new MemoryAccountStore();
    const account = await store.createAccount('player@example.com', PASSWORD, 'Ace');
    await expectCode(store.blockUser(account.id, '   '), 'invalid_display_name');
    await expectCode(store.reportUser(account.id, '', 'spam'), 'invalid_display_name');
    await expectCode(store.blockUser('missing-id', 'Zed'), 'not_found');
    await expectCode(store.reportUser('missing-id', 'Zed', 'spam'), 'not_found');
    await expectCode(store.listBlocked('missing-id'), 'not_found');
  });
});

describe('createAccountStore', () => {
  it('returns the memory store (non-production) without DATABASE_URL', () => {
    const { store, production } = createAccountStore({});
    expect(production).toBe(false);
    expect(store).toBeInstanceOf(MemoryAccountStore);

    const blank = createAccountStore({ DATABASE_URL: '   ' });
    expect(blank.production).toBe(false);
    expect(blank.store).toBeInstanceOf(MemoryAccountStore);
  });
});
