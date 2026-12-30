import type { Db } from '../db';
import { Files } from './store';

/** Files that were sent and never used, or that nothing shows any more. */
export async function clearOldFiles(db: Db, now: Date, dir?: string) {
  await db.query(
    `delete from file f where f.created_at < $1::timestamptz - interval '1 day'
       and not exists (select 1 from product p where p.photo_id = f.id)
       and not exists (select 1 from invoice_page g where g.original_id = f.id) and not exists (select 1 from invoice_page g where g.file_id = f.id)`,
    [now],
  );
  await new Files(dir).clear(db, now);
}
