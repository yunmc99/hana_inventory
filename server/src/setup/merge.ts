import type { Tx } from '../db';
import { AppError } from '../errors';
import { oneLine } from '../orders/cart';
import { refreshSearch } from '../products/search';
import { changeStock } from '../stock/change';

/** What a merge moved, so that undoing it can put exactly that back. */
interface Moved {
  stock: number | null;
  countedAt: string | null;
  /** The last stock_movement of the kept product right after the merge. */
  movement: number | null;
  others: { id: string; barcodes: string[]; items: string[]; receipts: string[] }[];
  group?: { id: string; productIds: string[] };
}

export interface MergeResult {
  mergeId: string;
  /** null: at least one of them was never counted, so the total is unknown. */
  stock: number | null;
}

/**
 * Makes several products one. The kept product gets every barcode and supplier item, and the
 * counts are added up. The others stay in the database as `merged`, so old links still work.
 */
export async function mergeProducts(tx: Tx, keepId: string, otherIds: string[], at: Date, group?: Moved['group']): Promise<MergeResult> {
  const ids = [keepId, ...otherIds];
  if (!otherIds.length || new Set(ids).size !== ids.length) throw new AppError('bad_input', '묶을 상품을 다시 골라 주세요.');
  const { rows } = await tx.query<{ id: string; status: string; stock: number | null; counted_at: Date | null }>(
    'select id, status, stock, counted_at from product where id = any($1) order by id for update',
    [ids],
  );
  if (rows.length !== ids.length) throw new AppError('not_found', '없는 상품이에요.', 404);
  if (rows.some((p) => p.status === 'merged')) throw new AppError('merged', '다른 상품과 묶였어요. 다시 열어 주세요.', 409);
  if (rows.some((p) => p.status === 'stopped')) throw new AppError('stopped', '판매 중지한 상품은 묶을 수 없어요.', 409);

  const keep = rows.find((p) => p.id === keepId)!;
  const moved: Moved = { stock: keep.stock, countedAt: keep.counted_at?.toISOString() ?? null, movement: null, others: [], group };
  for (const id of otherIds) {
    const barcodes = await tx.query<{ key: string }>('update barcode set product_id = $1 where product_id = $2 returning key', [keepId, id]);
    const items = await tx.query<{ id: string }>('update supplier_item set product_id = $1 where product_id = $2 returning id', [keepId, id]);
    const receipts = await tx.query<{ id: string }>('update pre_receipt set product_id = $1 where product_id = $2 returning id', [keepId, id]);
    moved.others.push({ id, barcodes: barcodes.rows.map((b) => b.key), items: items.rows.map((i) => i.id), receipts: receipts.rows.map((r) => r.id) });
  }

  const log = await tx.query<{ id: string }>('insert into merge_log (keep_id, moved, created_at) values ($1, $2, $3) returning id', [keepId, '{}', at]);
  const mergeId = log.rows[0]!.id;
  const stock = rows.some((p) => p.stock === null) ? null : rows.reduce((sum, p) => sum + p.stock!, 0);
  await changeStock(tx, { productId: keepId, reason: 'merge', ref: mergeId, set: stock, at });
  moved.movement = await lastMovement(tx, keepId);
  await tx.query('update merge_log set moved = $2 where id = $1', [mergeId, JSON.stringify(moved)]);
  await tx.query(`update product set status = 'merged', merged_into = $1 where id = any($2)`, [keepId, otherIds]);
  await refreshSearch(tx, keepId);
  await oneLine(tx, keepId);
  return { mergeId, stock };
}

export async function undoMerge(tx: Tx, mergeId: string, at: Date) {
  const { rows } = await tx.query<{ keep_id: string; moved: Moved; undone_at: Date | null }>(
    'select keep_id, moved, undone_at from merge_log where id = $1 for update',
    [mergeId],
  );
  if (!rows[0]) throw new AppError('not_found', '되돌릴 것이 없어요.', 404);
  const { keep_id: keepId, moved, undone_at } = rows[0];
  if (undone_at) throw new AppError('undone', '이미 되돌렸어요.', 409);
  const keep = await tx.query<{ status: string }>('select status from product where id = $1 for update', [keepId]);
  if (keep.rows[0]!.status === 'merged') throw new AppError('merged', '그 뒤에 또 묶였어요. 나중에 묶은 것부터 되돌려 주세요.', 409);
  if ((await lastMovement(tx, keepId)) !== moved.movement) throw new AppError('changed_since', '그 뒤에 재고가 또 바뀌었어요.', 409);

  for (const other of moved.others) {
    // Something moved to a third product in the meantime stays there.
    await tx.query('update barcode set product_id = $1 where key = any($2) and product_id = $3', [other.id, other.barcodes, keepId]);
    await tx.query('update supplier_item set product_id = $1 where id = any($2) and product_id = $3', [other.id, other.items, keepId]);
    await tx.query('update pre_receipt set product_id = $1 where id = any($2) and product_id = $3', [other.id, other.receipts, keepId]);
    await tx.query(`update product set status = 'active', merged_into = null where id = $1`, [other.id]);
    await refreshSearch(tx, other.id);
  }
  await changeStock(tx, { productId: keepId, reason: 'undo', ref: mergeId, set: moved.stock, at });
  await tx.query('update product set counted_at = $2 where id = $1', [keepId, moved.countedAt]);
  await refreshSearch(tx, keepId);
  await tx.query('update merge_log set undone_at = $2 where id = $1', [mergeId, at]);
  if (moved.group) await tx.query(`update group_suggestion set state = 'open', product_ids = $2 where id = $1`, [moved.group.id, moved.group.productIds]);
}

async function lastMovement(tx: Tx, productId: string): Promise<number | null> {
  const { rows } = await tx.query<{ id: number | null }>('select max(id) as id from stock_movement where product_id = $1', [productId]);
  return rows[0]!.id;
}
