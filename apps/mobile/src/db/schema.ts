import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Forward-only migrations tracked with PRAGMA user_version.
 * Never edit a released migration; append a new one. Migrations never drop user data.
 */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);

  CREATE TABLE accounts (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    currency TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '🏦',
    color TEXT NOT NULL DEFAULT '#3c87f7',
    opening_balance INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE categories (
    id TEXT PRIMARY KEY NOT NULL,
    name_key TEXT,
    name TEXT,
    kind TEXT NOT NULL CHECK (kind IN ('expense','income')),
    icon_type TEXT NOT NULL DEFAULT 'emoji' CHECK (icon_type IN ('emoji','image')),
    icon TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#8e8e93',
    is_default INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE transactions (
    id TEXT PRIMARY KEY NOT NULL,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    kind TEXT NOT NULL CHECK (kind IN ('income','expense','transfer_out','transfer_in','fee')),
    amount INTEGER NOT NULL,
    currency TEXT NOT NULL,
    date TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    transfer_id TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_tx_account_date ON transactions(account_id, date);
  CREATE INDEX idx_tx_date ON transactions(date);
  CREATE INDEX idx_tx_category ON transactions(category_id);
  CREATE INDEX idx_tx_transfer ON transactions(transfer_id);

  CREATE TABLE exchange_rates (
    base TEXT NOT NULL,
    quote TEXT NOT NULL,
    rate TEXT NOT NULL,
    as_of TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('manual','api','transfer')),
    PRIMARY KEY (base, quote, as_of)
  );

  INSERT INTO categories (id, name_key, kind, icon, color, is_default, sort_order) VALUES
    ('cat_food',        'cat.food',        'expense', '🛒', '#34c759', 1, 1),
    ('cat_restaurants', 'cat.restaurants', 'expense', '🍽️', '#ff9500', 1, 2),
    ('cat_housing',     'cat.housing',     'expense', '🏠', '#5856d6', 1, 3),
    ('cat_bills',       'cat.bills',       'expense', '💡', '#ffcc00', 1, 4),
    ('cat_transport',   'cat.transport',   'expense', '🚌', '#007aff', 1, 5),
    ('cat_health',      'cat.health',      'expense', '💊', '#ff3b30', 1, 6),
    ('cat_shopping',    'cat.shopping',    'expense', '🛍️', '#af52de', 1, 7),
    ('cat_leisure',     'cat.leisure',     'expense', '🎬', '#ff2d55', 1, 8),
    ('cat_education',   'cat.education',   'expense', '📚', '#32ade6', 1, 9),
    ('cat_family',      'cat.family',      'expense', '👪', '#a2845e', 1, 10),
    ('cat_gifts',       'cat.gifts',       'expense', '🎁', '#ff6482', 1, 11),
    ('cat_travel',      'cat.travel',      'expense', '✈️', '#30b0c7', 1, 12),
    ('cat_other_exp',   'cat.other',       'expense', '📦', '#8e8e93', 1, 99),
    ('cat_salary',      'cat.salary',      'income',  '💼', '#34c759', 1, 1),
    ('cat_freelance',   'cat.freelance',   'income',  '💻', '#30d158', 1, 2),
    ('cat_gift_in',     'cat.giftIn',      'income',  '🎁', '#ff6482', 1, 3),
    ('cat_refund',      'cat.refund',      'income',  '↩️', '#32ade6', 1, 4),
    ('cat_invest',      'cat.invest',      'income',  '📈', '#5856d6', 1, 5),
    ('cat_other_inc',   'cat.other',       'income',  '💰', '#8e8e93', 1, 99);
  `,
];

export async function migrate(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    const next = version + 1;
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]);
      await db.execAsync(`PRAGMA user_version = ${next}`);
    });
    version = next;
  }
}
