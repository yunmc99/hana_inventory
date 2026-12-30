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
  const { stock, receipts, received, out, closed } = rows[0]!.applied;

  const zeroed = await takeBack(tx, app, stock);
  await tx.query(`delete from price_history where source = 'invoice' and source_id = $1`, [id]);
  for (const { id: receipt, used } of receipts) await tx.query('update pre_receipt set remaining = least(count, remaining + $2) where id = $1', [receipt, used]);
  for (const { lineId, received: qty } of received) {
    await tx.query(`update order_line set received = greatest(0, received - $2), state = case when state = 'done' then 'open' else state end where id = $1`, [lineId, qty]);
  }
  await tx.query(`update order_line set state = 'open' where id = any($1) and state = 'out'`, [out]);
  await tx.query(`update order_line set state = 'open' where id = any($1) and state = 'closed'`, [closed]);
  // Whether the goods are in a count has to be asked again: somebody may have counted since.
  await tx.query(`update invoice set state = 'checking', done_at = null, applied = null, answers = answers - 'counted' where id = $1`, [id]);
  return { zeroed };
}

async function takeBack(tx: Tx, app: App, stock: Applied['stock']): Promise<string[]> {
  // Goods may have been joined with another product since. The line knows where they are now.
  const { rows } = await tx.query<{ productId: string; name: string; added: number; before: number | null; ref: string; first: number; alone: boolean }>(
    `select p.id as "productId", p.name, sum(m.delta)::int as added, (array_agg(m.before order by m.id))[1] as before, (array_agg(m.ref order by m.id))[1] as ref,
       not exists (select 1 from stock_movement o where o.product_id = p.id and o.id > min(m.id) and o.id <> all($1)) as alone
     from stock_movement m join invoice_line l on l.id = m.ref join supplier_item i on i.id = l.supplier_item_id join product p on p.id = i.product_id
     where m.id = any($1) and not exists (select 1 from jsonb_to_recordset($2) s("movementId" bigint, at timestamptz) where s."movementId" = m.id and p.counted_at > s.at)
     group by p.id order by p.id`,
    [stock.map((s) => s.movementId), JSON.stringify(stock)],
  );
  const zeroed: string[] = [];
  for (const { productId, name, added, before, ref, alone } of rows) {
    const change = { productId, reason: 'invoice_cancel', ref, at: app.now() } as const;
    const { clipped } = await changeStock(tx, before === null && alone ? { ...change, set: null } : { ...change, add: -added });
    if (clipped) zeroed.push(name);
  }
  return zeroed;
}
