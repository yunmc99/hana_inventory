import { EraseProducts, MoveProducts, type Place, type ProductRecords, SomeProducts, type TidyResult } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { write } from '../once';
import { type Move, saveUndo } from '../undo';
import { checkCategory } from './create';
import { eraseThese, recordsOf } from './erase';

const gone = () => new AppError('changed', '그 사이에 목록이 바뀌었어요. 다시 골라 주세요.', 409);

/** Moves products and says where each of them was. The caller has checked the place. */
export async function moveTo(tx: Tx, where: string, args: unknown[], to: Place): Promise<{ n: number; moves: Move[] }> {
  // Always in the same order, so two phones that change the same products wait for each other instead of blocking.
  const { rows } = await tx.query<{ id: string; categoryId: string | null; sub: string }>(
    `select id, category_id as "categoryId", sub from product where status <> 'merged' and ${where} order by id for update`,
    args,
  );
  const moves = new Map<string, Move>();
  for (const { id, categoryId, sub } of rows) {
    if (categoryId === to.categoryId && sub === to.sub) continue;
    const key = `${categoryId} ${sub}`;
    const move = moves.get(key) ?? { from: { categoryId, sub }, to, ids: [] };
    moves.set(key, { ...move, ids: [...move.ids, id] });
  }
  const ids = [...moves.values()].flatMap((m) => m.ids);
  if (ids.length) await tx.query('update product set category_id = $2, sub = $3 where id = any($1)', [ids, to.categoryId, to.sub]);
  return { n: rows.length, moves: [...moves.values()] };
}

/** What is done to many products at once. A product that was joined or deleted in the meantime is passed over. */
export function tidyRoutes(app: FastifyInstance) {
  write(app, 'POST', '/api/products/move', MoveProducts, async (tx, { ids, ...to }): Promise<TidyResult> => {
    await checkCategory(tx, to.categoryId, to.sub);
    const { n, moves } = await moveTo(tx, 'id = any($1)', [ids], to);
    if (!n) throw gone();
    return { n, undo: moves.length ? await saveUndo(tx, { moves }, app.now()) : null };
  });

  write(app, 'POST', '/api/products/stop', SomeProducts, async (tx, { ids }): Promise<TidyResult> => {
    // Taking it back looks for products that were stopped at exactly this moment.
    const at = app.now();
    const stopped = await stopThese(tx, ids, at);
    if (!stopped.length) throw gone();
    return { n: stopped.length, undo: await saveUndo(tx, { stops: { ids: stopped, at: at.toISOString() } }, at) };
  });

  // It only reads, but the ids of a whole category are too long for an address.
  app.post('/api/products/records', async (req): Promise<ProductRecords[]> => recordsOf(app.db, SomeProducts.parse(req.body).ids));

  write(app, 'POST', '/api/products/erase', EraseProducts, async (tx, { ids, stopRest }) => {
    const { erased, kept } = await eraseThese(tx, ids);
    const stopped = stopRest ? await stopThese(tx, kept, app.now()) : [];
    if (!erased.length && !stopped.length) throw gone();
    return { erased: erased.length, stopped: stopped.length };
  });
}

/** Gives back the ids of those that were still sold until now. */
export async function stopThese(tx: Tx, ids: string[], at: Date): Promise<string[]> {
  const { rows } = await tx.query<{ id: string }>(`select id from product where id = any($1) and status = 'active' order by id for update`, [ids]);
  const active = rows.map((p) => p.id);
  if (active.length) await tx.query(`update product set status = 'stopped', stopped_at = $2 where id = any($1)`, [active, at]);
  return active;
}
