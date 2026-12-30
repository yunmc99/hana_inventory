import { type LineState, type LineStock, MAX_COUNT, type OrderUnit } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { write } from '../once';
import { idParam } from '../params';
import { COUNTED_SINCE } from '../products/queries';
import { changeStock } from '../stock/change';

const Received = z.strictObject({
  lineId: z.uuid(),
  /** In the unit of the order. */
  qty: z.int().min(1).max(MAX_COUNT),
  /** When a person says how many a box holds. */
  perBox: z.int().min(1).max(MAX_COUNT).optional(),
  /** Whether the stock has these goods already. Asked only when a person changed it after the order went out. */
  counted: z.boolean().optional(),
});

const once = (ids: string[]) => new Set(ids).size === ids.length;
const Many = z.strictObject({ lines: z.array(Received).min(1).max(500).refine((lines) => once(lines.map((l) => l.lineId))) });
const Reopen = z.strictObject({ lineIds: z.array(z.uuid()).min(1).max(500).refine(once) });

interface Line {
  id: string;
  supplier_item_id: string;
  supplier_id: string;
  product_id: string;
  qty: number;
  received: number;
  unit: OrderUnit;
  state: LineState;
  per_box: number | null;
  counted_since: boolean;
}

async function lockLine(tx: Tx, id: string): Promise<Line> {
  const { rows } = await tx.query<Line & { sent: boolean }>(
    `select l.id, l.supplier_item_id, o.supplier_id, i.product_id, l.qty, l.received, l.unit, l.state, o.state = 'sent' as sent, coalesce(i.per_box, l.per_box, p.per_box) as per_box,
       ${COUNTED_SINCE} is not null as counted_since
     from order_line l join purchase_order o on o.id = l.order_id join supplier_item i on i.id = l.supplier_item_id join product p on p.id = i.product_id
     where l.id = $1 for update of l`,
    [id],
  );
  if (!rows[0]) throw new AppError('not_found', '없는 발주예요.', 404);
  if (!rows[0].sent) throw new AppError('not_sent', '아직 안 보낸 발주예요.', 409);
  return rows[0];
}

async function openLine(tx: Tx, id: string): Promise<Line> {
  const line = await lockLine(tx, id);
  if (line.state !== 'open') throw new AppError('finished', '이미 끝난 발주예요.', 409);
  return line;
}

/** Locks first the lines and then their products, always in the same order, so that two phones never wait for each other. */
async function lockAll<T extends { lineId: string }>(tx: Tx, wanted: T[], lock: (tx: Tx, id: string) => Promise<Line>): Promise<(T & { line: Line })[]> {
  const locked: (T & { line: Line })[] = [];
  for (const one of [...wanted].sort((a, b) => a.lineId.localeCompare(b.lineId))) locked.push({ ...one, line: await lock(tx, one.lineId) });
  await tx.query('select 1 from product where id = any($1) order by id for update', [locked.map((l) => l.line.product_id)]);
  return locked;
}

/** Goods that came without an invoice. Prices stay as they are; the invoice brings them later. */
async function receive(tx: Tx, line: Line, qty: number, counted: boolean | undefined, at: Date): Promise<LineStock> {
  if (line.unit === 'box' && !line.per_box) throw new AppError('no_per_box', '1박스에 몇 개인지 먼저 넣어 주세요.');
  const count = line.unit === 'box' ? qty * line.per_box! : qty;
  if (count > MAX_COUNT) throw new AppError('too_many', '재고는 999,999개까지만 넣을 수 있어요.');
  if (line.counted_since && counted === undefined) throw new AppError('counted', '재고를 고칠 때 이 물건도 넣었는지 골라 주세요.', 409);
  const { delta, after } = await changeStock(tx, { productId: line.product_id, reason: 'receive', ref: line.id, add: line.counted_since && counted ? 0 : count, at });
  await tx.query(
    `insert into pre_receipt (product_id, supplier_id, count, remaining, source, line_id, qty, added, created_at) values ($1, $2, $3, $3, 'order', $4, $5, $6, $7)`,
    [line.product_id, line.supplier_id, count, line.id, qty, delta, at],
  );
  await addReceived(tx, line.id, qty);
  return { lineId: line.id, stock: after };
}

const addReceived = (tx: Tx, lineId: string, qty: number) =>
  tx.query(`update order_line set received = received + $2, state = case when received + $2 >= qty then 'done' else 'open' end where id = $1`, [lineId, qty]);

/** Takes back the last thing that was said about a line. */
async function reopen(tx: Tx, line: Line, at: Date): Promise<LineStock> {
  if (line.state === 'out' || line.state === 'closed') {
    await tx.query(`update order_line set state = 'open' where id = $1`, [line.id]);
    return { lineId: line.id, stock: await stockOf(tx, line.product_id) };
  }
  if (!line.received) throw new AppError('nothing', '되돌릴 것이 없어요.', 409);
  const { rows } = await tx.query<{ id: string; product_id: string; qty: number; added: number; used: boolean; counted: boolean }>(
    `select r.id, r.product_id, r.qty, r.added, r.remaining < r.count as used, coalesce(p.counted_at > r.created_at, false) as counted
     from pre_receipt r join product p on p.id = r.product_id where r.line_id = $1 order by r.created_at desc, r.id limit 1 for update of r`,
    [line.id],
  );
  const last = rows[0];
  if (!last || last.used) throw new AppError('invoiced', '이미 invoice로 입고했어요.', 409);
  // Someone has counted the shelf since, so the count is right without this.
  if (!last.counted) await changeStock(tx, { productId: last.product_id, reason: 'receive_cancel', ref: line.id, add: -last.added, at });
  await tx.query('delete from pre_receipt where id = $1', [last.id]);
  await tx.query(`update order_line set received = received - $2, state = 'open' where id = $1`, [line.id, last.qty]);
  return { lineId: line.id, stock: await stockOf(tx, last.product_id) };
}

const stockOf = async (tx: Tx, productId: string) => (await tx.query<{ stock: number | null }>('select stock from product where id = $1', [productId])).rows[0]!.stock;

/**
 * Marks what a delivery brought as received, the oldest open order first. It does not touch the stock.
 * Goods that a `pre_receipt` already covers have settled their line, so leave them out.
 * `sentBy`: orders that went out after that day are about other goods.
 */
export async function settleOrders(tx: Tx, x: { supplierId: string; productId: string; boxes: number; each: number; sentBy?: { day: string; timeZone: string } }): Promise<{ lineId: string; received: number }[]> {
  const { rows } = await tx.query<{ id: string; left: number; unit: OrderUnit; per_box: number | null }>(
    `select l.id, l.qty - l.received as "left", l.unit, coalesce(i.per_box, l.per_box, p.per_box) as per_box
     from order_line l join purchase_order o on o.id = l.order_id join supplier_item i on i.id = l.supplier_item_id join product p on p.id = i.product_id
     where o.supplier_id = $1 and i.product_id = $2 and o.state = 'sent' and l.state = 'open' and ($3::date is null or (o.sent_at at time zone $4)::date <= $3)
     order by o.sent_at, o.id, l.sort for update of l`,
    [x.supplierId, x.productId, x.sentBy?.day ?? null, x.sentBy?.timeZone ?? 'UTC'],
  );
  let { boxes, each } = x;
  const settled: { lineId: string; received: number }[] = [];
  for (const { id, left, unit, per_box: perBox } of rows) {
    let received: number;
    if (unit === 'box') {
      const whole = Math.min(left, boxes);
      boxes -= whole;
      const fromEach = perBox ? Math.min(left - whole, Math.floor(each / perBox)) : 0;
      each -= fromEach * (perBox ?? 0);
      received = whole + fromEach;
    } else {
      // Opens as many boxes as it takes. What is left of the last one goes on to the next line.
      const opened = perBox && left > each ? Math.min(boxes, Math.ceil((left - each) / perBox)) : 0;
      boxes -= opened;
      each += opened * (perBox ?? 0);
      received = Math.min(left, each);
      each -= received;
    }
    if (!received) continue;
    await addReceived(tx, id, received);
    settled.push({ lineId: id, received });
  }
  return settled;
}

export function receiveRoutes(app: FastifyInstance) {
  const lineId = (req: Parameters<typeof idParam>[0]) => idParam(req, '없는 발주예요.');

  write(app, 'POST', '/api/orders/receive', Many, async (tx, input) => {
    const stocks: LineStock[] = [];
    for (const { qty, perBox, counted, line } of await lockAll(tx, input.lines, openLine)) {
      if (perBox) {
        await tx.query('update supplier_item set per_box = $2, per_box_ok = true where id = $1', [line.supplier_item_id, perBox]);
        line.per_box = perBox;
      }
      stocks.push(await receive(tx, line, qty, counted, app.now()));
    }
    return stocks;
  });

  write(app, 'POST', '/api/orders/lines/:id/out', z.unknown(), async (tx, _input, req) => {
    const { id } = await openLine(tx, lineId(req));
    await tx.query(`update order_line set state = 'out' where id = $1`, [id]);
  });

  write(app, 'POST', '/api/orders/lines/:id/close', z.unknown(), async (tx, _input, req) => {
    const { id } = await openLine(tx, lineId(req));
    await tx.query(`update order_line set state = 'closed' where id = $1`, [id]);
  });

  write(app, 'POST', '/api/orders/reopen', Reopen, async (tx, { lineIds }) => {
    const stocks: LineStock[] = [];
    for (const { line } of await lockAll(tx, lineIds.map((lineId) => ({ lineId })), lockLine)) stocks.push(await reopen(tx, line, app.now()));
    return stocks;
  });
}
