import { barcodeKey, ProductInput } from '@hana/core';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { changeStock } from '../stock/change';
import { refreshSearch } from './search';

/** A product may only carry a finer kind that its category has. */
export async function checkCategory(tx: Tx, categoryId: string | null, sub: string) {
  if (!categoryId && !sub) return;
  const { rows } = await tx.query<{ ok: boolean }>(`select $2 = '' or $2 = any(subs) as ok from category where id = $1 for key share`, [categoryId, sub]);
  if (!rows[0]) throw new AppError('bad_input', '없는 카테고리예요.');
  if (!rows[0].ok) throw new AppError('bad_input', '그 카테고리에 없는 종류예요.');
}

export async function addBarcode(tx: Tx, productId: string, raw: string) {
  const key = barcodeKey(raw);
  const added = await tx.query('insert into barcode (key, raw, product_id) values ($1, $2, $3) on conflict do nothing', [key, raw.trim(), productId]);
  if (added.rowCount) return;
  const { rows } = await tx.query<{ id: string; name: string }>('select p.id, p.name from barcode b join product p on p.id = b.product_id where b.key = $1', [key]);
  if (rows[0]!.id !== productId) throw new AppError('barcode_taken', `이미 "${rows[0]!.name}"에 있는 바코드예요.`, 409);
}

export async function createProduct(tx: Tx, input: ProductInput, at: Date): Promise<string> {
  const p = ProductInput.parse(input);
  await checkCategory(tx, p.categoryId, p.sub);
  const { rows } = await tx.query<{ id: string }>(
    'insert into product (name, size, category_id, sub, price, per_box, created_at) values ($1, $2, $3, $4, $5, $6, $7) returning id',
    [p.name, p.size, p.categoryId, p.sub, p.price, p.perBox, at],
  );
  const { id } = rows[0]!;
  await refreshSearch(tx, id);
  if (p.barcode) await addBarcode(tx, id, p.barcode);
  if (p.count !== undefined) {
    await changeStock(tx, { productId: id, reason: 'register', set: p.count, at });
    // The invoice these came with may still be on its way.
    if (p.count) await tx.query(`insert into pre_receipt (product_id, count, remaining, source, added, created_at) values ($1, $2, $2, 'register', $2, $3)`, [id, p.count, at]);
  }
  return id;
}
