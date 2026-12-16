import type { SQLiteDatabase } from 'expo-sqlite';

/** UTC timestamp with millisecond precision, evaluated by SQLite. */
const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
/** Remote changes are applied with this flag set so they are not re-reported as local edits. */
const LOCAL_WRITE = "(SELECT value FROM sync_meta WHERE key = 'applying_remote') IS NOT '1'";

/**
 * Forward-only migrations tracked with PRAGMA user_version.
 * Never edit a released migration; append a new one. Migrations never drop user data.
 */
const MIGRATIONS: string[] = [
  // v1: base schema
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
  // v2: sync readiness (see syncReadinessMigration)
  syncReadinessMigration(),
  // v3: offline cache of the last downloaded rate feeds (device-local, never synced or backed up)
  `
  CREATE TABLE rate_cache (
    base TEXT PRIMARY KEY NOT NULL,
    feed_date TEXT NOT NULL,
    fetched_at TEXT NOT NULL,
    rates TEXT NOT NULL
  );
  `,
];

/**
 * Prepares the database for multi-device sync without changing any app behaviour.
 *
 *  - every syncable row gets `updated_at` (UTC, ms) so conflicts can be resolved last-writer-wins;
 *  - `change_log` records which rows changed locally (an outbox the sync engine drains);
 *  - `tombstones` remember hard-deleted rows so deletions can be propagated;
 *  - `sync_meta` holds a random per-install `device_id` (kept out of `settings`, so it is never
 *    exported in a backup and a restored backup can never clone another device's identity).
 *
 * All of it is maintained by triggers, so every write path (current and future) is covered and the
 * repository's queries stay unchanged: live tables never contain deleted rows.
 */
function syncReadinessMigration(): string {
  const entities = [
    { name: 'account', table: 'accounts', key: (r: string) => `${r}.id`, where: (r: string) => `id = ${r}.id` },
    { name: 'category', table: 'categories', key: (r: string) => `${r}.id`, where: (r: string) => `id = ${r}.id` },
    { name: 'transaction', table: 'transactions', key: (r: string) => `${r}.id`, where: (r: string) => `id = ${r}.id` },
    {
      name: 'rate',
      table: 'exchange_rates',
      key: (r: string) => `${r}.base || '|' || ${r}.quote || '|' || ${r}.as_of`,
      where: (r: string) => `base = ${r}.base AND quote = ${r}.quote AND as_of = ${r}.as_of`,
    },
  ];
  const EPOCH = '1970-01-01T00:00:00.000Z';

  const parts: string[] = [
    `CREATE TABLE sync_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
     INSERT INTO sync_meta (key, value) VALUES ('device_id', lower(hex(randomblob(16))));

     CREATE TABLE change_log (
       seq INTEGER PRIMARY KEY AUTOINCREMENT,
       entity TEXT NOT NULL,
       entity_id TEXT NOT NULL
     );
     CREATE INDEX idx_change_log_entity ON change_log(entity, entity_id);

     CREATE TABLE tombstones (
       entity TEXT NOT NULL,
       entity_id TEXT NOT NULL,
       deleted_at TEXT NOT NULL,
       PRIMARY KEY (entity, entity_id)
     );`,
  ];

  for (const e of entities) parts.push(`ALTER TABLE ${e.table} ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';`);

  // Backfill. Built-in categories get the epoch so that any real edit, on any device, wins over the seed.
  parts.push(
    `UPDATE accounts SET updated_at = created_at;
     UPDATE transactions SET updated_at = created_at;
     UPDATE categories SET updated_at = CASE WHEN is_default = 1 THEN '${EPOCH}' ELSE ${NOW} END;
     UPDATE exchange_rates SET updated_at = ${NOW};`,
  );
  // Everything that exists today is pending for the first sync.
  for (const e of entities) {
    parts.push(`INSERT INTO change_log (entity, entity_id) SELECT '${e.name}', ${e.key('t')} FROM ${e.table} t;`);
  }

  for (const e of entities) {
    parts.push(`
    CREATE TRIGGER trg_${e.name}_ai AFTER INSERT ON ${e.table}
    WHEN NEW.updated_at = '' AND ${LOCAL_WRITE}
    BEGIN
      UPDATE ${e.table} SET updated_at = ${NOW} WHERE ${e.where('NEW')};
      DELETE FROM tombstones WHERE entity = '${e.name}' AND entity_id = ${e.key('NEW')};
      INSERT INTO change_log (entity, entity_id) VALUES ('${e.name}', ${e.key('NEW')});
    END;

    -- Fires only when the writer did not set updated_at itself (local edits); remote changes carry their own.
    CREATE TRIGGER trg_${e.name}_au AFTER UPDATE ON ${e.table}
    WHEN NEW.updated_at IS OLD.updated_at AND ${LOCAL_WRITE}
    BEGIN
      UPDATE ${e.table} SET updated_at = ${NOW} WHERE ${e.where('NEW')};
      INSERT INTO change_log (entity, entity_id) VALUES ('${e.name}', ${e.key('NEW')});
    END;

    CREATE TRIGGER trg_${e.name}_ad AFTER DELETE ON ${e.table}
    WHEN ${LOCAL_WRITE}
    BEGIN
      INSERT OR REPLACE INTO tombstones (entity, entity_id, deleted_at) VALUES ('${e.name}', ${e.key('OLD')}, ${NOW});
      INSERT INTO change_log (entity, entity_id) VALUES ('${e.name}', ${e.key('OLD')});
    END;`);
  }
  return parts.join('\n');
}

export const SCHEMA_VERSION = MIGRATIONS.length;

/** Runs pending migrations (all of them unless `target` is given, which is only useful in tests). */
export async function migrate(db: SQLiteDatabase, target: number = MIGRATIONS.length): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  while (version < target) {
    const next = version + 1;
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]);
      await db.execAsync(`PRAGMA user_version = ${next}`);
    });
    version = next;
  }
}
