import type { SQLiteDatabase } from 'expo-sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  addTransaction, addTransfer, createAccount, createCategory, deleteAccount, deleteCategory, deleteRate, deleteTransaction,
  eraseAll, exportAll, getTransfer, importAll, setAccountArchived, updateTransfer, upsertRate,
} from '../repo';
import { migrate, SCHEMA_VERSION } from '../schema';
import { acknowledgeChanges, countPendingChanges, getDeviceId, getPendingChanges } from '../sync';
import { adapter } from './sqlite-adapter';

let n = 0;
vi.mock('expo-crypto', () => ({ randomUUID: () => `id-${++n}` }));

let db: SQLiteDatabase;
const acct = (name: string, currency = 'EUR', openingBalance = 0) =>
  createAccount(db, { name, type: 'checking', currency, icon: '🏦', color: '#000', openingBalance });
const spend = (accountId: string, amount = 100) =>
  addTransaction(db, { accountId, categoryId: null, kind: 'expense', amount, date: '2026-03-01', note: '' });
const pending = async () => (await getPendingChanges(db)).changes;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isIso = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s);

beforeEach(async () => {
  db = adapter();
  await migrate(db);
  await acknowledgeChanges(db, (await getPendingChanges(db, 10_000)).cursor); // start each test from a clean outbox
});

describe('migration to the sync-ready schema', () => {
  it('upgrades an existing v1 database: backfills timestamps and queues existing rows', async () => {
    const old = adapter();
    await migrate(old, 1);
    await old.runAsync(
      "INSERT INTO accounts (id, name, type, currency, opening_balance, created_at) VALUES ('a1', 'Old', 'checking', 'EUR', 500, '2025-01-02T03:04:05.678Z')",
    );
    await old.runAsync(
      "INSERT INTO transactions (id, account_id, kind, amount, currency, date, created_at) VALUES ('t1', 'a1', 'expense', -100, 'EUR', '2025-01-03', '2025-01-03T10:00:00.000Z')",
    );
    await migrate(old);
    expect((await old.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version).toBe(SCHEMA_VERSION);
    const acc = await old.getFirstAsync<{ updated_at: string }>("SELECT updated_at FROM accounts WHERE id = 'a1'");
    expect(acc?.updated_at).toBe('2025-01-02T03:04:05.678Z');
    const seeded = await old.getFirstAsync<{ updated_at: string }>("SELECT updated_at FROM categories WHERE id = 'cat_food'");
    expect(seeded?.updated_at).toBe('1970-01-01T00:00:00.000Z'); // any real edit beats the seed
    const batch = await getPendingChanges(old, 10_000);
    const ids = batch.changes.filter((c) => c.entity !== 'category').map((c) => `${c.entity}:${c.id}`);
    expect(ids).toEqual(expect.arrayContaining(['account:a1', 'transaction:t1']));
  });

  it('gives every install its own stable device id', async () => {
    const id = await getDeviceId(db);
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(await getDeviceId(db)).toBe(id);
    const other = adapter();
    await migrate(other);
    expect(await getDeviceId(other)).not.toBe(id);
  });
});

describe('local change tracking', () => {
  it('stamps new rows and reports them as upserts', async () => {
    const a = await acct('Main');
    const t = await spend(a);
    const changes = await pending();
    const byKey = new Map(changes.map((c) => [`${c.entity}:${c.id}`, c]));
    const acc = byKey.get(`account:${a}`);
    const tx = byKey.get(`transaction:${t}`);
    expect(acc?.op).toBe('upsert');
    expect(tx?.op).toBe('upsert');
    if (acc?.op === 'upsert') {
      expect(isIso(acc.updatedAt)).toBe(true);
      expect(acc.row.name).toBe('Main');
    }
  });

  it('bumps updated_at on edits and sends each row once with its latest state', async () => {
    const a = await acct('Main');
    const before = (await pending()).find((c) => c.id === a);
    await sleep(5);
    await setAccountArchived(db, a, true);
    await updateAccountName(a, 'Renamed');
    const changes = (await pending()).filter((c) => c.id === a);
    expect(changes.length).toBe(1);
    const c = changes[0];
    expect(c.op).toBe('upsert');
    if (c.op === 'upsert' && before?.op === 'upsert') {
      expect(c.row.name).toBe('Renamed');
      expect(c.row.archived).toBe(1);
      expect(c.updatedAt > before.updatedAt).toBe(true);
    }
  });

  it('records deletions as tombstones, and a create-then-delete only reports the deletion', async () => {
    const a = await acct('Main');
    const t = await spend(a);
    await acknowledgeChanges(db, (await getPendingChanges(db)).cursor);
    await deleteTransaction(db, t);
    const c = (await pending()).find((x) => x.id === t);
    expect(c).toMatchObject({ entity: 'transaction', op: 'delete' });
    if (c?.op === 'delete') expect(isIso(c.deletedAt)).toBe(true);

    const fresh = await spend(a);
    await deleteTransaction(db, fresh);
    expect((await pending()).filter((x) => x.id === fresh)).toEqual([expect.objectContaining({ op: 'delete' })]);
  });

  it('removes the tombstone when a row with the same id comes back (restore)', async () => {
    const a = await acct('Main', 'EUR', 1000);
    await spend(a, 250);
    const backup = await exportAll(db);
    await eraseAll(db);
    expect((await pending()).some((c) => c.op === 'delete' && c.id === a)).toBe(true);
    await importAll(db, backup);
    const mine = (await pending()).filter((c) => c.id === a);
    expect(mine).toEqual([expect.objectContaining({ op: 'upsert' })]);
    const left = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM tombstones WHERE entity_id = ?", [a]);
    expect(left?.n).toBe(0);
  });

  it('tracks exchange rates by their composite key', async () => {
    await upsertRate(db, { base: 'EUR', quote: 'USD', rate: 1.1, asOf: '2026-03-01', source: 'manual' });
    await upsertRate(db, { base: 'EUR', quote: 'USD', rate: 1.2, asOf: '2026-03-01', source: 'manual' }); // same key: update
    let rates = (await pending()).filter((c) => c.entity === 'rate');
    expect(rates).toEqual([expect.objectContaining({ id: 'EUR|USD|2026-03-01', op: 'upsert' })]);
    await deleteRate(db, 'EUR', 'USD', '2026-03-01');
    rates = (await pending()).filter((c) => c.entity === 'rate');
    expect(rates).toEqual([expect.objectContaining({ id: 'EUR|USD|2026-03-01', op: 'delete' })]);
  });

  it('tracks cascaded deletions of an account (operations and both legs of transfers)', async () => {
    const a = await acct('A');
    const b = await acct('B', 'USD');
    await spend(a);
    const tr = await addTransfer(db, { fromAccountId: a, toAccountId: b, amountOut: 1000, amountIn: 1100, fee: 5, date: '2026-03-02', note: '' });
    const legs = (await getTransfer(db, tr))!;
    await acknowledgeChanges(db, (await getPendingChanges(db)).cursor);
    await deleteAccount(db, a);
    const dels = (await pending()).filter((c) => c.op === 'delete');
    const ids = dels.map((d) => `${d.entity}:${d.id}`);
    expect(ids).toEqual(expect.arrayContaining([`account:${a}`, `transaction:${legs.from.id}`, `transaction:${legs.to.id}`, `transaction:${legs.fee!.id}`]));
  });

  it('tracks custom category deletion and the uncategorised operations', async () => {
    const a = await acct('A');
    const c = await createCategory(db, { name: 'Pets', kind: 'expense', iconType: 'emoji', icon: '🐶', color: '#fff' });
    const t = await addTransaction(db, { accountId: a, categoryId: c, kind: 'expense', amount: 100, date: '2026-03-01', note: '' });
    await acknowledgeChanges(db, (await getPendingChanges(db)).cursor);
    await deleteCategory(db, c);
    const ch = await pending();
    expect(ch.find((x) => x.id === c)?.op).toBe('delete');
    const tx = ch.find((x) => x.id === t);
    expect(tx?.op).toBe('upsert');
    if (tx?.op === 'upsert') expect(tx.row.category_id).toBeNull();
  });

  it('does not report writes made while applying a remote change', async () => {
    await db.runAsync("INSERT INTO sync_meta (key, value) VALUES ('applying_remote', '1')");
    await db.runAsync(
      "INSERT INTO accounts (id, name, type, currency, created_at, updated_at) VALUES ('remote-a', 'From server', 'cash', 'EUR', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')",
    );
    await db.runAsync("UPDATE accounts SET name = 'Edited remotely', updated_at = '2026-02-01T00:00:00.000Z' WHERE id = 'remote-a'");
    await db.runAsync("DELETE FROM accounts WHERE id = 'remote-a'");
    await db.runAsync("DELETE FROM sync_meta WHERE key = 'applying_remote'");
    expect(await pending()).toEqual([]);
    const t = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM tombstones');
    expect(t?.n).toBe(0);
  });
});

describe('outbox', () => {
  it('acknowledges only what was read; later edits stay pending', async () => {
    const a = await acct('A');
    const batch = await getPendingChanges(db);
    expect(batch.changes.length).toBe(1);
    await spend(a); // happens after the batch was read
    await acknowledgeChanges(db, batch.cursor);
    const left = await pending();
    expect(left.map((c) => c.entity)).toEqual(['transaction']);
    expect(await countPendingChanges(db)).toBe(1);
    await acknowledgeChanges(db, (await getPendingChanges(db)).cursor);
    expect(await countPendingChanges(db)).toBe(0);
  });

  it('pages through large backlogs without losing or repeating rows', async () => {
    const a = await acct('A');
    for (let i = 0; i < 7; i++) await spend(a, 100 + i);
    const seen: string[] = [];
    for (;;) {
      const batch = await getPendingChanges(db, 3);
      if (!batch.changes.length) break;
      seen.push(...batch.changes.map((c) => c.id));
      await acknowledgeChanges(db, batch.cursor);
    }
    expect(seen.length).toBe(8); // the account + 7 operations
    expect(new Set(seen).size).toBe(8);
  });
});

describe('transfers keep stable ids across edits', () => {
  it('updates legs in place so concurrent edits target the same rows', async () => {
    const a = await acct('A', 'EUR');
    const b = await acct('B', 'USD');
    const tr = await addTransfer(db, { fromAccountId: a, toAccountId: b, amountOut: 1000, amountIn: 1100, fee: 5, date: '2026-03-02', note: '' });
    const before = (await getTransfer(db, tr))!;
    await updateTransfer(db, tr, { fromAccountId: a, toAccountId: b, amountOut: 2000, amountIn: 2300, fee: 10, date: '2026-03-03', note: 'x' });
    const after = (await getTransfer(db, tr))!;
    expect([after.from.id, after.to.id, after.fee!.id]).toEqual([before.from.id, before.to.id, before.fee!.id]);
    expect(after.from.amount).toBe(-2000);
    expect(after.fee!.amount).toBe(-10);
    // Dropping the fee removes just that leg (and tombstones it).
    await acknowledgeChanges(db, (await getPendingChanges(db)).cursor);
    await updateTransfer(db, tr, { fromAccountId: a, toAccountId: b, amountOut: 2000, amountIn: 2300, date: '2026-03-03', note: 'x' });
    expect((await getTransfer(db, tr))!.fee).toBeNull();
    const ch = await pending();
    expect(ch.find((c) => c.id === before.fee!.id)?.op).toBe('delete');
    expect(ch.find((c) => c.id === before.from.id)?.op).toBe('upsert');
  });
});

async function updateAccountName(id: string, name: string) {
  await db.runAsync('UPDATE accounts SET name = ? WHERE id = ?', [name, id]);
}
