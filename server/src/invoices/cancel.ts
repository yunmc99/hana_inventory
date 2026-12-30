import type { FastifyInstance } from 'fastify';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { changeStock } from '../stock/change';
import { lockInvoice } from './answer';
import { lockShop } from './finish';
import type { Applied } from './load';

type App = Pick<FastifyInstance, 'now'>;

/** Takes back what the finish changed. The invoice can be put right and finished again. */
export async function cancelInvoice(tx: Tx, app: App, id: string): Promise<{ zeroed: string[] }> {
  if ((await lockInvoice(tx, id)) !== 'done') throw new AppError('not_done', '아직 입고하지 않은 invoice예요.', 409);
  await lockShop(tx, id);
  const { rows } = await tx.query<{ applied: Applied }>('select applied from invoice where id = $1', [id]);
  const { stock, receipts, received, out, closed, company } = rows[0]!.applied;

  const zeroed = await takeBack(tx, app, stock);
  await tx.query(`delete from price_history where source = 'invoice' and source_id = $1`, [id]);
  for (const { id: receipt, used } of receipts) await tx.query('update pre_receipt set remaining = least(count, remaining + $2) where id = $1', [receipt, used]);
  for (const { lineId, received: qty } of received) {
    await tx.query(`update order_line set received = greatest(0, received - $2), state = case when state = 'done' then 'open' else state end where id = $1`, [lineId, qty]);
  }
  await tx.query(`update order_line set state = 'open' where id = any($1) and state = 'out'`, [out]);
  await tx.query(`update order_line set state = 'open' where id = any($1) and state = 'closed'`, [closed]);
  if (company) {
    await tx.query(
      `update supplier s set invoice_name = case when s.invoice_name = v.supplier_name then $3 else s.invoice_name end, invoice_layout = case when s.invoice_layout = v.layout then $4::jsonb else s.invoice_layout end
       from invoice v where v.id = $1 and s.id = $2`,
      [id, company.id, company.name, company.layout && JSON.stringify(company.layout)],
    );
  }
  // Whoever cancels may have said the wrong thing about a count. It is asked again.
  await tx.query(`update invoice set state = 'checking', done_at = null, applied = null, answers = answers - 'counted' where id = $1`, [id]);
  return { zeroed };
}

async function takeBack(tx: Tx, app: App, stock: Applied['stock']): Promise<string[]> {
  // From the product they went into, not from the one the line means now. When that was joined with another, they are there.
  // Whoever counted a product while they were on it has put its stock right already.
  const { rows } = await tx.query<{ productId: string; name: string; added: number; before: number | null; ref: string; alone: boolean }>(
    `with recursive r as (
       select m.id as movement, p.id, p.merged_into, coalesce(p.counted_at > s.at, false) as counted
       from jsonb_to_recordset($1) s("movementId" bigint, at timestamptz) join stock_movement m on m.id = s."movementId" join product p on p.id = m.product_id
       union all
       select r.movement, p.id, p.merged_into, r.counted or coalesce(p.counted_at > g.created_at, false)
       from r join product p on p.id = r.merged_into
         left join merge_log g on g.keep_id = p.id and g.undone_at is null and g.moved->'others' @> jsonb_build_array(jsonb_build_object('id', r.id))
     )
     select p.id as "productId", p.name, sum(m.delta)::int as added, (array_agg(m.before order by m.id))[1] as before, (array_agg(m.ref order by m.id))[1] as ref,
       not exists (select 1 from stock_movement o where o.product_id = p.id and o.id > min(m.id) and o.id <> all(array_agg(m.id))) as alone
     from r join stock_movement m on m.id = r.movement join product p on p.id = r.id
     where r.merged_into is null and not r.counted group by p.id order by p.id`,
    [JSON.stringify(stock)],
  );
  const zeroed: string[] = [];
  for (const { productId, name, added, before, ref, alone } of rows) {
    const change = { productId, reason: 'invoice_cancel', ref, at: app.now() } as const;
    const { clipped } = await changeStock(tx, before === null && alone ? { ...change, set: null } : { ...change, add: -added });
    if (clipped) zeroed.push(name);
  }
  return zeroed;
}
