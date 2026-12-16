/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';

import type { SQLiteDatabase } from 'expo-sqlite';

/** Minimal async adapter so the real repository code runs against node's built-in SQLite. */
export function adapter(file = ':memory:'): SQLiteDatabase {
  const db = new DatabaseSync(file);
  const a = {
    execAsync: async (sql: string) => void db.exec(sql),
    runAsync: async (sql: string, p: unknown[] = []) => void db.prepare(sql).run(...(p as never[])),
    getAllAsync: async (sql: string, p: unknown[] = []) => db.prepare(sql).all(...(p as never[])),
    getFirstAsync: async (sql: string, p: unknown[] = []) => db.prepare(sql).get(...(p as never[])) ?? null,
    withTransactionAsync: async (fn: () => Promise<void>) => {
      db.exec('BEGIN');
      try {
        await fn();
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return a as unknown as SQLiteDatabase;
}

