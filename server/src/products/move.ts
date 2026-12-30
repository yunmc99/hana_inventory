import { barcodeKey } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { write } from '../once';
import { oneLine } from '../orders/cart';
import { idParam } from '../params';
import { addBarcode, createProduct } from './create';
import { lockProduct } from './routes';
import { refreshSearch } from './search';

/** `null` takes it out into a new product of its own. */
const To = z.strictObject({ productId: z.uuid().nullable() });

async function sibling(tx: Tx, of: string, change: { name?: string; size?: string; perBox?: number | null }, at: Date): Promise<string> {
  const { rows } = await tx.query<{ name: string; size: string; category_id: string | null; sub: string; per_box: number | null }>(
    'select name, size, category_id, sub, per_box from product where id = $1',
    [of],
  );
  const { name, size, category_id: categoryId, sub, per_box: perBox } = rows[0]!;
  // Nobody has counted the new one by itself, so it starts without a count.
  return createProduct(tx, { name, size, categoryId, sub, perBox, ...change }, at);
}

/** Putting barcodes and supplier items on the right product. Prices stay with their supplier item. */
export function moveRoutes(app: FastifyInstance) {
  write(app, 'POST', '/api/products/:id/barcodes', z.strictObject({ raw: z.string().trim().min(1) }), async (tx, { raw }, req) => {
    const id = idParam(req);
    await lockProduct(tx, id);
    await addBarcode(tx, id, raw);
  });

  write(app, 'POST', '/api/barcodes/:raw/move', To, async (tx, { productId }, req) => {
    const key = barcodeKey((req.params as { raw: string }).raw);
    const { rows } = await tx.query<{ product_id: string }>('select product_id from barcode where key = $1 for update', [key]);
    if (!rows[0]) throw new AppError('not_found', '없는 바코드예요.', 404);
    if (productId) await lockProduct(tx, productId);
    const to = productId ?? (await sibling(tx, rows[0].product_id, {}, app.now()));
    await tx.query('update barcode set product_id = $2 where key = $1', [key, to]);
    return { productId: to };
  });

  write(app, 'POST', '/api/supplier-items/:id/move', To, async (tx, { productId }, req) => {
    const id = idParam(req, '없는 거래처 상품이에요.');
    const { rows } = await tx.query<{ product_id: string | null; name: string; size: string; per_box: number | null }>(
      'select product_id, name, size, per_box from supplier_item where id = $1 for update',
      [id],
    );
    if (!rows[0]) throw new AppError('not_found', '없는 거래처 상품이에요.', 404);
    const { product_id: from, name, size, per_box: perBox } = rows[0];
    if (productId) await lockProduct(tx, productId);
    const to = productId ?? (from ? await sibling(tx, from, { name, size, perBox }, app.now()) : await createProduct(tx, { name, size, perBox }, app.now()));
    await tx.query('update supplier_item set product_id = $2 where id = $1', [id, to]);
    if (from) await refreshSearch(tx, from);
    await refreshSearch(tx, to);
    await oneLine(tx, to);
    return { productId: to };
  });
}
