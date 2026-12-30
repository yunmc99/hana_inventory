import { isDeepStrictEqual } from 'node:util';
import type { Place } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { freeName } from './categories/name';
import type { Tx } from './db';
import { AppError } from './errors';
import { write } from './once';
import { idParam } from './params';

/** Products that went from one place to another together. */
export interface Move {
  from: Place;
  to: Place;
  ids: string[];
}

export interface CategoryRow {
  name: string;
  art: string;
  sort: number;
  subs: string[];
}

/** What a change of many things replaced. */
export interface Was {
  /** `now` is null when it was deleted. */
  category?: { id: string; was: CategoryRow; now: CategoryRow | null };
  moves?: Move[];
  stops?: { ids: string[]; at: string };
}

export async function saveUndo(tx: Tx, was: Was, at: Date): Promise<string> {
  const { rows } = await tx.query<{ id: string }>('insert into undo (was, created_at) values ($1, $2) returning id', [JSON.stringify(was), at]);
  return rows[0]!.id;
}

const NOTHING = '되돌릴 것이 없어요.';
const changed = () => new AppError('changed', '그 사이에 또 바뀌어서 되돌릴 수 없어요.', 409);

/** Puts back only what is still the way the change left it. What somebody has changed since stays. */
export function undoRoutes(app: FastifyInstance) {
  write(app, 'POST', '/api/undo/:id', z.unknown(), async (tx, _input, req) => {
    const { rows } = await tx.query<{ was: Was }>('delete from undo where id = $1 returning was', [idParam(req, NOTHING)]);
    if (!rows[0]) throw new AppError('not_found', NOTHING, 404);
    const { category, moves = [], stops } = rows[0].was;
    if (category) await categoryBack(tx, category);
    const ids = [...moves.flatMap((m) => m.ids), ...(stops?.ids ?? [])];
    await tx.query('select 1 from product where id = any($1) order by id for update', [ids]);
    let n = 0;
    for (const move of moves) n += await moveBack(tx, move);
    // Somebody may have put a product under a finer kind that is gone again now.
    if (category) await tx.query(`update product set sub = '' where category_id = $1 and sub <> '' and sub <> all($2)`, [category.id, category.was.subs]);
    if (stops) {
      const back = await tx.query(`update product set status = 'active', stopped_at = null where id = any($1) and status = 'stopped' and stopped_at = $2`, [stops.ids, stops.at]);
      n += back.rowCount!;
    }
    if (!n && !category) throw changed();
    return { n };
  });
}

async function categoryBack(tx: Tx, { id, was, now }: NonNullable<Was['category']>) {
  const { rows } = await tx.query<CategoryRow>('select name, art, sort, subs from category where id = $1 for update', [id]);
  if (!isDeepStrictEqual(rows[0] ?? null, now)) throw changed();
  const row = [id, was.name, await freeName(tx, was.name, id), was.art, was.sort, was.subs];
  await tx.query(
    `insert into category (id, name, name_key, art, sort, subs) values ($1, $2, $3, $4, $5, $6)
     on conflict (id) do update set name = excluded.name, name_key = excluded.name_key, art = excluded.art, subs = excluded.subs`,
    row,
  );
}

async function moveBack(tx: Tx, { from, to, ids }: Move): Promise<number> {
  const { rows } = await tx.query<{ subs: string[] }>('select subs from category where id = $1 for key share', [from.categoryId]);
  // The category they came from is gone, so they stay where they are.
  if (from.categoryId && !rows[0]) return 0;
  const sub = rows[0]?.subs.includes(from.sub) ? from.sub : '';
  const back = await tx.query(`update product set category_id = $2, sub = $3 where id = any($1) and category_id is not distinct from $4 and sub = $5 and status <> 'merged'`, [
    ids,
    from.categoryId,
    sub,
    to.categoryId,
    to.sub,
  ]);
  return back.rowCount!;
}
