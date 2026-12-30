import pg from 'pg';

// Money and counts stay far below 2^53, so bigint columns can be plain numbers.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);
// Keep `date` columns as 'YYYY-MM-DD' instead of a Date at local midnight.
pg.types.setTypeParser(pg.types.builtins.DATE, (s) => s);

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function connect(url: string): Db {
  // For now pg checks the certificate for `require` too, and prints a warning about it. This says what it does.
  const pool = new pg.Pool({ connectionString: url.replace(/\bsslmode=require\b/, 'sslmode=verify-full'), max: 10 });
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
