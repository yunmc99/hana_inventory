import { barcodeKey, ProductInput, ProductPatch, type ScanResult } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { savePhoto } from '../files/routes';
import { fromInvoice } from '../invoices/barcode';
import { write } from '../once';
import { idParam } from '../params';
import { checkCategory, createProduct } from './create';
import { listRows, productDetail } from './queries';
import { refreshSearch, search, similar } from './search';

const notFound = () => new AppError('not_found', '없는 상품이에요.', 404);
const SORT = { low: 'p.stock asc nulls last,', high: 'p.stock desc nulls last,', name: '' };

const List = z.object({
  category: z.union([z.uuid(), z.literal('none')]).optional(),
  sub: z.string().optional(),
  sort: z.enum(['low', 'high', 'name']).default('low'),
  status: z.enum(['active', 'stopped']).default('active'),
});

/** Locks a product for editing. One that was joined into another can no longer change. */
export async function lockProduct(tx: Tx, id: string) {
  const { rows } = await tx.query<{ status: 'active' | 'stopped' | 'merged'; category_id: string | null; sub: string; photo_id: string | null }>(
    'select status, category_id, sub, photo_id from product where id = $1 for update',
    [id],
  );
  if (!rows[0]) throw notFound();
  if (rows[0].status === 'merged') throw new AppError('merged', '다른 상품과 묶였어요. 다시 열어 주세요.', 409);
  return rows[0];
}

export function productRoutes(app: FastifyInstance) {
  app.get('/api/products', { config: { long: true } }, async (req) => {
    const { category, sub, sort, status } = List.parse(req.query);
    const order = status === 'stopped' ? 'p.stopped_at desc,' : SORT[sort];
    return listRows(
      app.db,
      `p.status = $1 and ($2::text is null or coalesce(p.category_id::text, 'none') = $2) and ($3::text is null or p.sub = $3)
       order by ${order} p.name collate "ko-x-icu", p.id`,
      [status, category ?? null, sub || null],
    );
  });

  app.get<{ Querystring: { q?: string } }>('/api/search', async (req) => search(app.db, req.query.q ?? ''));

  app.get<{ Querystring: { name?: string; size?: string } }>('/api/similar', async (req) => similar(app.db, req.query.name ?? '', req.query.size ?? ''));

  app.get<{ Params: { raw: string } }>('/api/scan/:raw', async (req): Promise<ScanResult> => {
    const key = barcodeKey(req.params.raw);
    const { rows } = await app.db.query<{ product_id: string }>('select product_id from barcode where key = $1', [key]);
    if (rows[0]) return { product: (await productDetail(app.db, rows[0].product_id, app.timeZone))! };
    const [suggest] = await listRows(
      app.db,
      `p.status = 'active' and p.id in (select b.product_id from barcode b where substr(b.key, 2, 12) = substr($1, 2, 12) and b.key ~ '^\\d{14}$' and $1 ~ '^\\d{14}$')
       order by p.created_at limit 1`,
      [key],
    );
    const known = await fromInvoice(app.db, key, app.now());
    const same = known?.productId ? (await listRows(app.db, `p.id = $1 and p.status = 'active'`, [known.productId]))[0] : undefined;
    return { product: null, key, suggest: same ?? suggest ?? null, fromInvoice: known?.line ?? null };
  });

  app.get('/api/products/:id', async (req) => {
    // A product that was joined into another opens the one it became.
    const { rows } = await app.db.query<{ id: string }>(
      `with recursive r as (
         select id, merged_into from product where id = $1
         union all select p.id, p.merged_into from product p join r on p.id = r.merged_into
       ) select id from r where merged_into is null`,
      [idParam(req)],
    );
    const found = rows[0] && (await productDetail(app.db, rows[0].id, app.timeZone));
    if (!found) throw notFound();
    return found;
  });

  write(app, 'POST', '/api/products', ProductInput, async (tx, input) => ({ id: await createProduct(tx, input, app.now()) }));

  write(app, 'PATCH', '/api/products/:id', ProductPatch, async (tx, change, req) => {
    const id = idParam(req);
    const now = await lockProduct(tx, id);
    const moved = change.categoryId !== undefined && change.categoryId !== now.category_id;
    const sub = change.sub ?? (moved ? '' : now.sub);
    await checkCategory(tx, change.categoryId === undefined ? now.category_id : change.categoryId, sub);
    const columns = { name: change.name, size: change.size, category_id: change.categoryId, sub, price: change.price, per_box: change.perBox };
    const set = Object.entries(columns).filter(([, value]) => value !== undefined);
    await tx.query(`update product set ${set.map(([column], i) => `${column} = $${i + 2}`).join(', ')} where id = $1`, [id, ...set.map(([, value]) => value)]);
    await refreshSearch(tx, id);
  });

  write(app, 'POST', '/api/products/:id/stop', z.unknown(), async (tx, _input, req) => {
    const id = idParam(req);
    if ((await lockProduct(tx, id)).status === 'stopped') return;
    await tx.query(`update product set status = 'stopped', stopped_at = $2 where id = $1`, [id, app.now()]);
  });

  write(app, 'POST', '/api/products/:id/resume', z.unknown(), async (tx, _input, req) => {
    const id = idParam(req);
    await lockProduct(tx, id);
    await tx.query(`update product set status = 'active', stopped_at = null where id = $1`, [id]);
  });

  write(app, 'DELETE', '/api/products/:id', z.unknown(), async (tx, _input, req) => {
    const id = idParam(req);
    const { photo_id } = await lockProduct(tx, id);
    const used = await tx.query(
      `select 1 where exists (select 1 from supplier_item where product_id = $1) or exists (select 1 from product where merged_into = $1)
         or exists (select 1 from merge_log where keep_id = $1) or exists (select 1 from pre_receipt where product_id = $1 and source = 'order')`,
      [id],
    );
    if (used.rowCount) throw new AppError('in_use', '입고나 발주 기록이 있어서 지울 수 없어요. 판매 중지를 쓰세요.', 409);
    await tx.query('delete from barcode where product_id = $1', [id]);
    await tx.query('delete from stock_movement where product_id = $1', [id]);
    await tx.query('delete from pre_receipt where product_id = $1', [id]);
    await tx.query('delete from product where id = $1', [id]);
    if (photo_id) await tx.query('delete from file where id = $1', [photo_id]);
  });

  write(app, 'POST', '/api/products/:id/photo', z.object({ photo: z.instanceof(Buffer) }), async (tx, { photo }, req) => {
    const id = idParam(req);
    const { photo_id: old } = await lockProduct(tx, id);
    const photoId = await savePhoto(tx, app.files, photo, app.now());
    await tx.query('update product set photo_id = $2 where id = $1', [id, photoId]);
    if (old) await tx.query('delete from file where id = $1', [old]);
    return { photoId };
  });
}
