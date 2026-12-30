import { createHash } from 'node:crypto';
import { readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Db, Tx } from '../db';

/** Where photos and PDFs are kept: in the database, or in a folder when the database has to stay small. */
export class Files {
  constructor(private readonly dir?: string) {}

  /** Stops the server at its start when it may not write there, and not at the first photo. */
  async check() {
    if (!this.dir) return;
    const file = join(this.dir, '.check');
    await writeFile(file, '');
    await rm(file);
  }

  async save(tx: Tx, mime: string, bytes: Buffer, at: Date): Promise<string> {
    const { rows } = await tx.query<{ id: string }>('insert into file (mime, bytes, sha256, created_at) values ($1, $2, $3, $4) returning id', [
      mime,
      this.dir ? null : bytes,
      createHash('sha256').update(bytes).digest('hex'),
      at,
    ]);
    const { id } = rows[0]!;
    // Named by its row. When the change does not go through, `clear` finds a file that no row knows.
    if (this.dir) await writeFile(join(this.dir, id), bytes);
    return id;
  }

  async read(db: Db | Tx, id: string): Promise<{ mime: string; bytes: Buffer } | null> {
    const { rows } = await db.query<{ mime: string; bytes: Buffer | null }>('select mime, bytes from file where id = $1', [id]);
    if (!rows[0]) return null;
    const bytes = rows[0].bytes ?? (this.dir ? await readFile(join(this.dir, id)).catch(notThere) : null);
    return bytes && { mime: rows[0].mime, bytes };
  }

  /**
   * Deletes what the database does not know any more. With a month to go back in, a backup that was put back still finds
   * its photos, and a database that knows no file at all is not the shop's.
   */
  async clear(db: Db, now: Date) {
    if (!this.dir || !(await db.query('select 1 from file limit 1')).rowCount) return;
    const before = now.getTime() - MONTH;
    const names = (await readdir(this.dir)).filter((name) => UUID.test(name));
    const { rows } = await db.query<{ name: string }>('select name from unnest($1::uuid[]) name where not exists (select 1 from file where id = name)', [names]);
    for (const { name } of rows) {
      const file = join(this.dir, name);
      if ((await stat(file)).mtimeMs < before) await rm(file);
    }
  }
}

const MONTH = 30 * 86_400_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function notThere(error: NodeJS.ErrnoException) {
  if (error.code === 'ENOENT') return null;
  throw error;
}
