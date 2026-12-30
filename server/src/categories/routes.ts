import { CATEGORIES, CategoryInput, type Category, LOW, nameKey } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db, Tx } from '../db';
import { AppError } from '../errors';
import { write } from '../once';
import { idParam } from '../params';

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

async function freeName(tx: Tx, name: string, except: string | null) {
  const key = nameKey(name);
  if (!key) throw new AppError('bad_input', '이름을 넣어 주세요');
  const taken = await tx.query('select 1 from category where name_key = $1 and id is distinct from $2', [key, except]);
  if (taken.rowCount) throw new AppError('taken', '이미 있는 카테고리예요', 409);
  return key;
}

export function categoryRoutes(app: FastifyInstance) {
  app.get('/api/categories', async (): Promise<Category[]> => {
    const { rows } = await app.db.query<Category>(
      `select c.id, c.name, c.art, c.subs, count(p.id)::int as total, count(p.id) filter (where p.stock <= $1)::int as low
       from category c left join product p on p.category_id = c.id and p.status = 'active'
       group by c.id order by c.sort, c.name`,
      [LOW],
    );
    const none = await app.db.query<{ total: number; low: number }>(
      `select count(*)::int as total, count(*) filter (where stock <= $1)::int as low from product where category_id is null and status = 'active'`,
      [LOW],
    );
    if (none.rows[0]!.total) rows.push({ id: 'none', name: '카테고리 없음', art: 'bag', subs: [], ...none.rows[0]! });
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

  write(app, 'PATCH', '/api/categories/:id', CategoryInput.partial(), async (tx, { name, art }, req) => {
    const id = idParam(req, NO_CATEGORY);
    const key = name === undefined ? null : await freeName(tx, name, id);
    const done = await tx.query(
      'update category set name = coalesce($2, name), name_key = coalesce($3, name_key), art = coalesce($4, art) where id = $1',
      [id, name ?? null, key, art ?? null],
    );
    if (!done.rowCount) throw new AppError('not_found', NO_CATEGORY, 404);
  });

  write(app, 'DELETE', '/api/categories/:id', z.unknown(), async (tx, _input, req) => {
    const id = idParam(req, NO_CATEGORY);
    const found = await tx.query('select 1 from category where id = $1 for update', [id]);
    if (!found.rowCount) throw new AppError('not_found', NO_CATEGORY, 404);
    const { rows } = await tx.query<{ n: number }>(`select count(*)::int as n from product where category_id = $1 and status = 'active'`, [id]);
    if (rows[0]!.n) throw new AppError('in_use', `상품 ${rows[0]!.n}가지를 다른 카테고리로 옮기면 지울 수 있어요.`, 409);
    // Only stopped and joined products are left. They come back without a category.
    await tx.query(`update product set category_id = null, sub = '' where category_id = $1`, [id]);
    await tx.query('delete from category where id = $1', [id]);
  });
}
