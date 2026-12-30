import { artOf, type MergeGroup, type SetupCount, sameSize } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { write } from '../once';
import { idParam } from '../params';
import { listRows } from '../products/queries';
import { mergeProducts, undoMerge } from './merge';

const NO_GROUP = '없는 묶기 후보예요.';

/** The size most of the rows have. Sizes that nobody can read count as fitting anywhere. */
function usualSize(sizes: string[]): string {
  const votes = (size: string) => sizes.filter((other) => other && sameSize(size, other)).length;
  return sizes.filter(Boolean).reduce((best, size) => (votes(size) > votes(best) ? size : best), sizes.find(Boolean) ?? '');
}

async function lockGroup(tx: Tx, id: string): Promise<string[]> {
  const { rows } = await tx.query<{ product_ids: string[] }>(`select product_ids from group_suggestion where id = $1 and state = 'open' for update`, [id]);
  if (!rows[0]) throw new AppError('not_found', NO_GROUP, 404);
  return rows[0].product_ids;
}

export function setupRoutes(app: FastifyInstance) {
  app.get('/api/setup/groups', async (): Promise<MergeGroup[]> => {
    const { rows } = await app.db.query<{ id: string; art: string | null; sub: string; rows: Omit<MergeGroup['rows'][number], 'differs'>[] }>(
      `select g.id, (array_agg(c.art order by p.created_at, x.n))[1] as art, (array_agg(p.sub order by p.created_at, x.n))[1] as sub,
         jsonb_agg(jsonb_build_object('productId', p.id, 'name', p.name, 'size', p.size, 'stock', p.stock, 'supplier',
           (select coalesce(string_agg(distinct s.name, ', '), '') from supplier_item i join supplier s on s.id = i.supplier_id where i.product_id = p.id)
         ) order by p.created_at, x.n) as rows
       from group_suggestion g cross join unnest(g.product_ids) with ordinality x(id, n)
         join product p on p.id = x.id and p.status = 'active' left join category c on c.id = p.category_id
       where g.state = 'open' group by g.id having count(*) > 1 order by g.sort, g.id`,
    );
    return rows.map((g) => {
      const usual = usualSize(g.rows.map((r) => r.size));
      const { name, size } = g.rows[0]!;
      return { id: g.id, name, size, art: artOf(g.art, g.sub), rows: g.rows.map((r) => ({ ...r, differs: !sameSize(usual, r.size) })) };
    });
  });

  write(app, 'POST', '/api/setup/groups/:id/merge', z.strictObject({ productIds: z.array(z.uuid()) }), async (tx, { productIds }, req) => {
    const id = idParam(req, NO_GROUP);
    const all = await lockGroup(tx, id);
    if (productIds.some((p) => !all.includes(p))) throw new AppError('bad_input', '묶을 상품을 다시 골라 주세요.');
    if (productIds.length < 2) {
      await tx.query(`update group_suggestion set state = 'separate' where id = $1`, [id]);
      return { mergeId: null, keepId: null, stock: null };
    }
    const { rows } = await tx.query<{ id: string }>('select id from product where id = any($1) order by created_at, array_position($2, id)', [productIds, all]);
    const [keepId, ...others] = rows.map((p) => p.id) as [string, ...string[]];
    const merged = await mergeProducts(tx, keepId, others, app.now(), { id, productIds: all });
    // Two sizes of one product often come as one group. What was left out may belong together too.
    const rest = all.filter((p) => !productIds.includes(p));
    await tx.query('update group_suggestion set product_ids = $2, state = $3 where id = $1', [id, rest, rest.length > 1 ? 'open' : 'merged']);
    return { ...merged, keepId };
  });

  write(app, 'POST', '/api/setup/groups/:id/separate', z.unknown(), async (tx, _input, req) => {
    const id = idParam(req, NO_GROUP);
    await lockGroup(tx, id);
    await tx.query(`update group_suggestion set state = 'separate' where id = $1`, [id]);
  });

  write(app, 'POST', '/api/setup/groups/:id/later', z.unknown(), async (tx, _input, req) => {
    const id = idParam(req, NO_GROUP);
    await lockGroup(tx, id);
    await tx.query('update group_suggestion set sort = (select max(sort) + 1 from group_suggestion) where id = $1', [id]);
  });

  const Undo = z.union([z.strictObject({ mergeId: z.uuid() }), z.strictObject({ groupId: z.uuid() })]);
  write(app, 'POST', '/api/setup/undo', Undo, async (tx, input) => {
    if ('mergeId' in input) return undoMerge(tx, input.mergeId, app.now());
    const { rowCount } = await tx.query(`update group_suggestion set state = 'open' where id = $1 and state = 'separate'`, [input.groupId]);
    if (!rowCount) throw new AppError('not_found', '되돌릴 것이 없어요.', 404);
  });

  app.get<{ Querystring: { categoryId?: string } }>('/api/setup/count', async (req): Promise<SetupCount> => {
    const all = await app.db.query<{ total: number; done: number }>(
      `select count(*)::int as total, count(stock)::int as done from product where status = 'active'`,
    );
    const categories = await app.db.query<SetupCount['categories'][number]>(
      `select coalesce(c.id::text, 'none') as id, coalesce(c.name, '카테고리 없음') as name, coalesce(c.art, 'bag') as art, count(*)::int as left
       from product p left join category c on c.id = p.category_id
       where p.status = 'active' and p.stock is null group by c.id order by c.sort nulls last, c.name`,
    );
    const rows = await listRows(
      app.db,
      `p.status = 'active' and p.stock is null and ($1::text is null or coalesce(p.category_id::text, 'none') = $1)
       order by c.sort nulls last, p.sub, p.name collate "ko-x-icu", p.id limit 50`,
      [req.query.categoryId || null],
    );
    return { ...all.rows[0]!, categories: categories.rows, rows };
  });
}
