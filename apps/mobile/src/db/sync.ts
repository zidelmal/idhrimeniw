import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Local half of multi-device sync. There is no network code here: this module only exposes the data a
 * sync engine needs (who am I, what changed since the last push) and lets it acknowledge what it sent.
 * Change tracking itself is done by SQLite triggers, see `syncReadinessMigration` in schema.ts.
 */

export type SyncEntity = 'account' | 'category' | 'transaction' | 'rate';

export type PendingChange =
  /** The current state of a row (raw database columns, including `updated_at`). */
  | { entity: SyncEntity; id: string; op: 'upsert'; updatedAt: string; row: Record<string, unknown> }
  /** The row no longer exists; `deletedAt` orders the deletion against edits made elsewhere. */
  | { entity: SyncEntity; id: string; op: 'delete'; deletedAt: string };

export type PendingBatch = {
  changes: PendingChange[];
  /** Pass to `acknowledgeChanges` once the server has stored every change of this batch. */
  cursor: number;
};

const TABLES: Record<SyncEntity, string> = {
  account: 'accounts',
  category: 'categories',
  transaction: 'transactions',
  rate: 'exchange_rates',
};

/** Random id of this installation. It survives backups/restores and "erase all data". */
export async function getDeviceId(db: SQLiteDatabase): Promise<string> {
  const r = await db.getFirstAsync<{ value: string }>("SELECT value FROM sync_meta WHERE key = 'device_id'");
  if (!r) throw new Error('Database is not migrated');
  return r.value;
}

export async function countPendingChanges(db: SQLiteDatabase): Promise<number> {
  const r = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM (SELECT 1 FROM change_log GROUP BY entity, entity_id)');
  return r?.n ?? 0;
}

async function loadRow(db: SQLiteDatabase, entity: SyncEntity, id: string): Promise<Record<string, unknown> | null> {
  if (entity === 'rate') {
    const [base, quote, asOf] = id.split('|');
    return db.getFirstAsync('SELECT * FROM exchange_rates WHERE base = ? AND quote = ? AND as_of = ?', [base, quote, asOf]);
  }
  return db.getFirstAsync(`SELECT * FROM ${TABLES[entity]} WHERE id = ?`, [id]);
}

/**
 * Local changes not yet acknowledged, oldest first, one entry per row carrying its latest state
 * (editing a row ten times offline sends it once; creating then deleting it sends only the deletion).
 */
export async function getPendingChanges(db: SQLiteDatabase, limit = 500): Promise<PendingBatch> {
  const entries = await db.getAllAsync<{ entity: SyncEntity; entity_id: string; seq: number }>(
    'SELECT entity, entity_id, MAX(seq) AS seq FROM change_log GROUP BY entity, entity_id ORDER BY seq LIMIT ?',
    [limit],
  );
  const changes: PendingChange[] = [];
  for (const e of entries) {
    const row = await loadRow(db, e.entity, e.entity_id);
    if (row) {
      changes.push({ entity: e.entity, id: e.entity_id, op: 'upsert', updatedAt: String(row.updated_at), row });
      continue;
    }
    const t = await db.getFirstAsync<{ deleted_at: string }>('SELECT deleted_at FROM tombstones WHERE entity = ? AND entity_id = ?', [
      e.entity,
      e.entity_id,
    ]);
    if (t) changes.push({ entity: e.entity, id: e.entity_id, op: 'delete', deletedAt: t.deleted_at });
  }
  return { changes, cursor: entries.length ? entries[entries.length - 1].seq : 0 };
}

/** Marks everything up to `cursor` as delivered. Changes made after the batch was read stay pending. */
export async function acknowledgeChanges(db: SQLiteDatabase, cursor: number): Promise<void> {
  await db.runAsync('DELETE FROM change_log WHERE seq <= ?', [cursor]);
}
