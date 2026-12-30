import { MAX_COUNT } from '@hana/core';
import type { Tx } from '../db';
import { AppError } from '../errors';

export type StockReason = 'first_count' | 'adjust' | 'undo' | 'register' | 'merge' | 'receive' | 'receive_cancel';

export interface StockChange {
  before: number | null;
  after: number | null;
  delta: number;
  /** True when the change would have gone below 0 and stopped there. */
  clipped: boolean;
  movementId: number | null;
}

/** `add` moves from the current count. `set` replaces it; null means "not counted". */
type Change = { productId: string; reason: StockReason; ref?: string; at: Date } & ({ add: number } | { set: number | null });

/** Someone looked at the shelf, so the count is right as of now. */
const COUNTS: ReadonlySet<StockReason> = new Set(['first_count', 'adjust', 'register']);

/**
 * The only code that changes product.stock. It locks the product, so two phones never lose each
 * other's change, and writes one stock_movement for every change.
 */
export async function changeStock(tx: Tx, c: Change): Promise<StockChange> {
  const before = await lockStock(tx, c.productId);
  if ('add' in c && before === null) return { before, after: null, delta: 0, clipped: false, movementId: null };

  const wanted = 'add' in c ? before! + c.add : c.set;
  if (wanted !== null && wanted > MAX_COUNT) throw new AppError('too_many', '재고는 999,999개까지만 넣을 수 있어요.');
  const after = wanted === null ? null : Math.max(0, wanted);
  const movementId = after === before ? null : await move(tx, c.productId, before, after, c.reason, c.ref ?? null, c.at);
  if ('set' in c && after !== null && COUNTS.has(c.reason)) {
    await tx.query('update product set counted_at = $2 where id = $1', [c.productId, c.at]);
  }
  return { before, after, delta: (after ?? 0) - (before ?? 0), clipped: after !== wanted, movementId };
}

/** Puts back the count from before a change, unless something else has changed it since. */
export async function undoStock(tx: Tx, movementId: number, at: Date): Promise<StockChange> {
  const { rows } = await tx.query<{ product_id: string; before: number | null; reason: string }>(
    `select product_id, before, reason from stock_movement where id = $1 and reason in ('first_count', 'adjust')`,
    [movementId],
  );
  const wrong = rows[0];
  if (!wrong) throw new AppError('not_found', '되돌릴 것이 없어요.', 404);
  const now = await lockStock(tx, wrong.product_id);
  const last = await tx.query<{ id: number }>('select id from stock_movement where product_id = $1 order by id desc limit 1', [wrong.product_id]);
  if (last.rows[0]!.id !== movementId) throw new AppError('changed_since', '그 뒤에 재고가 또 바뀌었어요.', 409);
  const id = await move(tx, wrong.product_id, now, wrong.before, 'undo', null, at);
  return { before: now, after: wrong.before, delta: (wrong.before ?? 0) - (now ?? 0), clipped: false, movementId: id };
}

async function lockStock(tx: Tx, productId: string): Promise<number | null> {
  const { rows } = await tx.query<{ stock: number | null; status: string }>('select stock, status from product where id = $1 for update', [productId]);
  if (!rows[0]) throw new AppError('not_found', '없는 상품이에요.', 404);
  // A phone that still shows the old product would overwrite the joined count with part of it.
  if (rows[0].status === 'merged') throw new AppError('merged', '다른 상품과 묶였어요. 다시 열어 주세요.', 409);
  return rows[0].stock;
}

async function move(tx: Tx, productId: string, before: number | null, after: number | null, reason: StockReason, ref: string | null, at: Date) {
  await tx.query('update product set stock = $2, counted_at = case when $2::int is null then null else counted_at end where id = $1', [productId, after]);
  const { rows } = await tx.query<{ id: number }>(
    'insert into stock_movement (product_id, before, delta, after, reason, ref, created_at) values ($1, $2, $3, $4, $5, $6, $7) returning id',
    [productId, before, (after ?? 0) - (before ?? 0), after, reason, ref, at],
  );
  return rows[0]!.id;
}
