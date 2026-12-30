import { readdir, readFile } from 'node:fs/promises';
import { type Db, inTx } from './db';

const DIR = new URL('../migrations/', import.meta.url);

/** Runs every migrations/*.sql that has not run yet, in name order. */
export async function migrate(db: Db): Promise<string[]> {
  const files = (await readdir(DIR)).filter((f) => f.endsWith('.sql')).sort();
  return inTx(db, async (tx) => {
    await tx.query('select pg_advisory_xact_lock(1)');
    await tx.query('create table if not exists schema_migration (name text primary key, ran_at timestamptz not null default now())');
    const { rows } = await tx.query<{ name: string }>('select name from schema_migration');
    const done = new Set(rows.map((r) => r.name));
    const todo = files.filter((f) => !done.has(f));
    for (const file of todo) {
      await tx.query(await readFile(new URL(file, DIR), 'utf8'));
      await tx.query('insert into schema_migration (name) values ($1)', [file]);
    }
    return todo;
  });
}
