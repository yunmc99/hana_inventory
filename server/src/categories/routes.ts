import { isDeepStrictEqual } from 'node:util';
import { CATEGORIES, CategoryInput, CategoryPatch, type Category, EraseCategory, LOW, nameKey, type TidyResult } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import type { Db, Tx } from '../db';
import { AppError } from '../errors';
import { write } from '../once';
import { idParam } from '../params';
import { checkCategory } from '../products/create';
import { moveTo } from '../products/tidy';
import { type CategoryRow, type Move, saveUndo } from '../undo';
import { freeName } from './name';

const NO_CATEGORY = '없는 카테고리예요.';

export async function addFirstCategories(tx: Db | Tx) {
  for (const [sort, c] of CATEGORIES.entries()) {
    await tx.query('insert into category (name, name_key, art, sort, subs) values ($1, $2, $3, $4, $5) on conflict do nothing', [
      c.name,
      nameKey(c.name),
      c.art,
      sort,
      c.subs,
    ]);
  }
}

/** Locks a category, so that no product comes in while it changes. */
async function lockCategory(tx: Tx, id: string): Promise<CategoryRow> {
  const { rows } = await tx.query<CategoryRow>('select name, art, sort, subs from category where id = $1 for update', [id]);
  if (!rows[0]) throw new AppError('not_found', NO_CATEGORY, 404);
  return rows[0];
}

/** Gives the finer kinds their new names, and the products with them. Says which products it changed. */
async function renameSubs(tx: Tx, id: string, now: string[], next: { name: string; was?: string }[], seen: string[] | undefined): Promise<Move[]> {
  const kept = new Map(next.flatMap((s) => (s.was === undefined ? [] : [[s.was, s.name]])));
  const same = kept.size === next.filter((s) => s.was !== undefined).length && [...kept.keys()].every((was) => now.includes(was));
  // Another phone was here first.
  if (!same || !isDeepStrictEqual(now, seen)) {
    throw new AppError('changed', '그 사이에 바뀌었어요. 다시 열어 주세요.', 409);
  }
  const moves = now
    .map((sub): Move => ({ from: { categoryId: id, sub }, to: { categoryId: id, sub: kept.get(sub) ?? '' }, ids: [] }))
    .filter((m) => m.from.sub !== m.to.sub);
  const { rows } = await tx.query<{ id: string; sub: string }>(`select id, sub from product where category_id = $1 and status <> 'merged' and sub = any($2) order by id for update`, [
    id,
    moves.map((m) => m.from.sub),
  ]);
  for (const p of rows) moves.find((m) => m.from.sub === p.sub)!.ids.push(p.id);
  // All at once: two kinds may have changed names with each other.
  await tx.query('update product set sub = m.new from unnest($2::text[], $3::text[]) m(old, new) where category_id = $1 and sub = m.old', [
    id,
    moves.map((m) => m.from.sub),
    moves.map((m) => m.to.sub),
  ]);
  return moves.filter((m) => m.ids.length);
}

export function categoryRoutes(app: FastifyInstance) {
  app.get('/api/categories', async (): Promise<Category[]> => {
    const { rows } = await app.db.query<Category>(
      `with n as (
         select category_id, sub, count(*)::int as total, (count(*) filter (where stock <= $1))::int as low from product where status = 'active' group by category_id, sub
       ), c as (
         select id, name, art, subs, sort from category
         union all select null, '카테고리 없음', 'bag', '{}', null where exists (select 1 from n where category_id is null)
       )
       select coalesce(c.id::text, 'none') as id, c.name, c.art, c.subs, coalesce(jsonb_object_agg(n.sub, n.total) filter (where n.sub <> ''), '{}') as counts,
         coalesce(sum(n.total), 0)::int as total, coalesce(sum(n.low), 0)::int as low
       from c left join n on n.category_id is not distinct from c.id
       group by c.id, c.name, c.art, c.subs, c.sort order by c.sort nulls last, c.name`,
      [LOW],
    );
    return rows;
  });

  write(app, 'POST', '/api/categories', CategoryInput, async (tx, { name, art }) => {
    const key = await freeName(tx, name, null);
    // One of the first categories may come back after it was deleted.
    const subs = CATEGORIES.find((c) => nameKey(c.name) === key)?.subs ?? [];
    const { rows } = await tx.query(
      'insert into category (name, name_key, art, subs, sort) values ($1, $2, $3, $4, (select coalesce(max(sort), 0) + 1 from category)) returning id',
      [name, key, art, subs],
    );
    return { id: rows[0].id };
  });

  write(app, 'PATCH', '/api/categories/:id', CategoryPatch, async (tx, { name, art, subs, seen }, req): Promise<Pick<TidyResult, 'undo'>> => {
    const id = idParam(req, NO_CATEGORY);
    const was = await lockCategory(tx, id);
    const now = { ...was, name: name ?? was.name, art: art ?? was.art, subs: subs?.map((s) => s.name) ?? was.subs };
    const key = await freeName(tx, now.name, id);
    const moves = subs ? await renameSubs(tx, id, was.subs, subs, seen) : [];
    await tx.query('update category set name = $2, name_key = $3, art = $4, subs = $5 where id = $1', [id, now.name, key, now.art, now.subs]);
    return { undo: await saveUndo(tx, { category: { id, was, now }, moves }, app.now()) };
  });

  write(app, 'DELETE', '/api/categories/:id', EraseCategory, async (tx, { to }, req): Promise<TidyResult> => {
    const id = idParam(req, NO_CATEGORY);
    const was = await lockCategory(tx, id);
    const { rows } = await tx.query<{ n: number }>(`select count(*)::int as n from product where category_id = $1 and status = 'active'`, [id]);
    const { n } = rows[0]!;
    if (n && !to) throw new AppError('in_use', `상품 ${n}가지를 다른 카테고리로 옮기면 지울 수 있어요.`, 409);
    if (to?.categoryId === id) throw new AppError('bad_input', '다른 카테고리를 골라 주세요.');
    if (to) await checkCategory(tx, to.categoryId, to.sub);
    // With nobody asked where to, only stopped products are left. They come back without a category.
    const { moves } = await moveTo(tx, 'category_id = $1', [id], to ?? { categoryId: null, sub: '' });
    // Joined products only stay behind as a trace.
    await tx.query(`update product set category_id = null, sub = '' where category_id = $1`, [id]);
    await tx.query('delete from category where id = $1', [id]);
    return { n, undo: await saveUndo(tx, { category: { id, was, now: null }, moves }, app.now()) };
  });
}
