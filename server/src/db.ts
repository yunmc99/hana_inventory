import { fileURLToPath } from 'node:url';
import pg from 'pg';

// Money and counts stay far below 2^53, so bigint columns can be plain numbers.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);
// Keep `date` columns as 'YYYY-MM-DD' instead of a Date at local midnight.
pg.types.setTypeParser(pg.types.builtins.DATE, (s) => s);

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

// From https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt. Good until April 2031.
const SUPABASE_ROOT = fileURLToPath(new URL('../certs/supabase-root-2021.crt', import.meta.url));

/** Supabase signs its own certificates, and the address it shows says nothing of encryption. Others stay as they are. */
export function secured(url: string): string {
  const u = new URL(url);
  if (!/\.supabase\.(com|co)$/.test(u.hostname)) return url;
  u.searchParams.set('sslmode', 'verify-full');
  u.searchParams.set('sslrootcert', SUPABASE_ROOT);
  return u.href;
}

export function connect(url: string): Db {
  // Supabase allows 15 at a time. An old server, a new one and the daily backup have to fit into that together.
  const pool = new pg.Pool({ connectionString: secured(url), max: 5 });
  // When the database restarts, every open connection reports an error. Without a listener that would stop the
  // whole server. The running request fails on its own, and the pool opens new connections for the next one.
  const lost = (error: Error) => console.error(`Lost a database connection: ${error.message}`);
  pool.on('error', lost);
  pool.on('connect', (client) => client.on('error', lost));
  return pool;
}

export async function inTx<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const tx = await db.connect();
  try {
    await tx.query('begin');
    const out = await fn(tx);
    await tx.query('commit');
    return out;
  } catch (e) {
    await tx.query('rollback').catch(() => {});
    throw e;
  } finally {
    tx.release();
  }
}
