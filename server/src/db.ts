import pg from 'pg';

// Money and counts stay far below 2^53, so bigint columns can be plain numbers.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);
// Keep `date` columns as 'YYYY-MM-DD' instead of a Date at local midnight.
pg.types.setTypeParser(pg.types.builtins.DATE, (s) => s);

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export const connect = (url: string): Db => new pg.Pool({ connectionString: url, max: 10 });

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
