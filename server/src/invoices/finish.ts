import { type DoneView, eachPrice, type Layout, type Money, nameKey, type NotAdded, type PriceUnit } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { settleOrders } from '../orders/receive';
import { changeStock } from '../stock/change';
import { openInvoice } from './answer';
import { type Applied, earlyGoods, type EarlyGoods, type Loaded, type LoadedLine, loadInvoice, pieces } from './load';
import { settled } from './view';

type App = Pick<FastifyInstance, 'now' | 'timeZone'>;

/** Puts the goods of an invoice into the stock, with their prices and what was ordered of them. All of it or nothing. */
export async function finishInvoice(tx: Tx, app: App, id: string): Promise<DoneView> {
  await lockShop(tx, id);
  const invoice = await openInvoice(tx, app, id);
  if (!settled(invoice)) throw new AppError('not_settled', '아직 확인할 것이 남았어요.', 409);

  const applied: Applied = { view: { stock: [], prices: [], notAdded: [], short: [], waiting: [] }, stock: [], receipts: [], received: [], out: [], closed: [] };
  await apply(tx, app, invoice, invoice.lines.filter((l) => l.kind === 'item' && !l.later), applied);
  const missing = Object.entries(invoice.answers.missing ?? {});
  applied.closed = await setLines(tx, missing.flatMap(([line, wait]) => (wait ? [] : line)), 'closed');
  applied.view.waiting = await stillWaiting(tx, missing.flatMap(([line, wait]) => (wait ? line : [])));

  applied.company = await knowPaper(tx, invoice);
  await tx.query(`update invoice set state = 'done', done_at = $2, applied = $3 where id = $1`, [id, app.now(), JSON.stringify(applied)]);
  // The page stays to look at. The big photo was only for reading.
  const { rows } = await tx.query<{ id: string }>(
    `update invoice_page g set original_id = null from file f where g.invoice_id = $1 and f.id = g.original_id and f.mime = 'image/jpeg' returning f.id`,
    [id],
  );
  await tx.query('delete from file where id = any($1)', [rows.map((f) => f.id)]);
  return { ...applied.view, later: invoice.lines.filter((l) => l.later).length };
}

/** Lines that were put off and are clear now go into the stock of an invoice that is done. */
export async function finishLater(tx: Tx, app: App, id: string) {
  const invoice = await loadInvoice(tx, app, id);
  if (invoice.problems.length) return;
  const ready = invoice.lines.filter((l) => l.waiting && l.state === 'ok');
  if (!ready.length) return;
  const applied = invoice.applied!;
  await apply(tx, app, invoice, ready, applied);
  await tx.query('update invoice set applied = $2 where id = $1', [id, JSON.stringify(applied)]);
}

/** The company first, then its open orders, then the products: always in this order, so that two phones never wait for each other. */
export async function lockShop(tx: Tx, invoiceId: string) {
  await tx.query('select 1 from invoice where id = $1 for update', [invoiceId]);
  // Not a full lock: a new item of the company, which another phone may be adding, points at this row.
  await tx.query('select 1 from supplier where id = (select supplier_id from invoice where id = $1) for no key update', [invoiceId]);
  await tx.query(
    `select 1 from order_line l join purchase_order o on o.id = l.order_id where o.state = 'sent' and o.supplier_id = (select supplier_id from invoice where id = $1) order by l.id for update of l`,
    [invoiceId],
  );
  // Those the lines mean now, and those a finish has changed, wherever these went since.
  await tx.query(
    `with recursive r as (
       select i.product_id as id from invoice_line l join supplier_item i on i.id = l.supplier_item_id where l.invoice_id = $1
       union select m.product_id from invoice v, jsonb_to_recordset(v.applied->'stock') s("movementId" bigint) join stock_movement m on m.id = s."movementId" where v.id = $1
       union select p.merged_into from product p join r on p.id = r.id where p.merged_into is not null
     ) select 1 from product where id in (select id from r) order by id for update`,
    [invoiceId],
  );
}

/** Remembers what the company calls itself on its paper and how it prints its table. Answers with what we thought before. */
async function knowPaper(tx: Tx, { id, supplierId, supplierName }: Loaded): Promise<Applied['company']> {
  const { rows } = await tx.query<{ id: string; name: string | null; layout: Layout | null }>('select id, invoice_name as name, invoice_layout as layout from supplier where id = $1 or invoice_name is not null', [supplierId]);
  await tx.query('update supplier s set invoice_layout = coalesce(v.layout, s.invoice_layout), invoice_name = coalesce(v.supplier_name, s.invoice_name) from invoice v where v.id = $1 and s.id = v.supplier_id', [id]);
  // One name means one company. The person who looked at the paper last is right.
  const others = rows.filter((s) => s.id !== supplierId && s.name && supplierName && nameKey(s.name) === nameKey(supplierName));
  if (others.length) await tx.query('update supplier set invoice_name = null where id = any($1)', [others.map((s) => s.id)]);
  return rows.find((s) => s.id === supplierId);
}

async function apply(tx: Tx, app: App, invoice: Loaded, lines: LoadedLine[], applied: Applied) {
  const early = await earlyGoods(tx, app, invoice, lines);
  const created = new Set(lines.filter((l) => l.productId === l.answers.created).map((l) => l.productId));
  await savePrices(tx, app, invoice, lines, applied);
  for (const line of lines) if (line.productId && !line.out) await receive(tx, app, invoice, line, early, created, applied);
  // Only what the other lines have not brought is out.
  for (const line of lines) {
    if (!line.productId || !line.out) continue;
    const { rows } = await tx.query<{ id: string }>(
      `select l.id from order_line l join purchase_order o on o.id = l.order_id join supplier_item i on i.id = l.supplier_item_id
       where o.supplier_id = $1 and i.product_id = $2 and o.state = 'sent' and l.state = 'open' and (o.sent_at at time zone $4)::date <= $3`,
      [invoice.supplierId, line.productId, invoice.date, app.timeZone],
    );
    applied.out.push(...(await setLines(tx, rows.map((l) => l.id), 'out')));
  }
  // A line that was put off can have become clear with another one. It is in the stock now, and must not go in again.
  await tx.query(`update invoice_line set state = 'open' where id = any($1) and state = 'later'`, [lines.map((l) => l.id)]);
}

const setLines = async (tx: Tx, ids: string[], state: 'out' | 'closed') =>
  (await tx.query<{ id: string }>(`update order_line set state = $2 where id = any($1) and state = 'open' returning id`, [ids, state])).rows.map((l) => l.id);

const stillWaiting = async (tx: Tx, ids: string[]) =>
  (
    await tx.query<DoneView['waiting'][number]>(
      `select p.name, l.qty - l.received as qty, l.unit from order_line l join supplier_item i on i.id = l.supplier_item_id join product p on p.id = i.product_id
       where l.id = any($1) and l.state = 'open' order by l.sort`,
      [ids],
    )
  ).rows;

async function receive(tx: Tx, app: App, invoice: Loaded, line: LoadedLine, early: EarlyGoods[], created: Set<string | null>, { view, ...applied }: Applied) {
  const productId = line.productId!;
  const name = line.productName!;
  const { qty, unit, got } = line;
  const came = pieces(line);
  if (came === null || got === null || qty === null || !unit) throw new Error(`The line ${line.id} is not settled.`);
  if (qty > got && got >= 0) view.short.push({ name, qty: qty - got, unit });
  if (!came) return;

  const at = app.now();
  /** Somebody has counted the shelf with these goods on it, or without them. */
  const inCount = line.counted && line.inCount;
  let received = 0;
  let settledBefore = 0;
  for (const goods of early) {
    const used = Math.min(goods.remaining, came - received);
    if (goods.productId !== productId || used <= 0 || (goods.source === 'register' && !inCount)) continue;
    goods.remaining -= used;
    received += used;
    if (goods.source === 'order') settledBefore += used;
    await tx.query('update pre_receipt set remaining = remaining - $2 where id = $1', [goods.id, used]);
    applied.receipts.push({ id: goods.id, used });
  }
  if (inCount && line.counted === 'since') notAdded(view, line, came, 'counted');
  else {
    if (received) notAdded(view, line, received, 'received');
    const add = came - received;
    const { rows } = await tx.query<{ stock: number | null }>('select stock from product where id = $1', [productId]);
    if (add && rows[0]!.stock === null && !created.has(productId)) notAdded(view, line, add, 'uncounted');
    else if (add) {
      const change = { productId, reason: 'invoice', ref: line.id, at } as const;
      const { delta, after, movementId } = await changeStock(tx, rows[0]!.stock === null ? { ...change, set: add } : { ...change, add });
      if (movementId !== null) applied.stock.push({ movementId, at: at.toISOString() });
      const same = view.stock.find((s) => s.productId === productId);
      if (same) Object.assign(same, { add: same.add + delta, after });
      else view.stock.push({ productId, name, add: delta, after: after! });
    }
  }

  if (came < 0) return;
  const sentBy = { day: invoice.date!, timeZone: app.timeZone };
  const left = came - settledBefore;
  const perBox = line.known?.perBox;
  if (unit === 'lb') {
    // Nobody orders by the pound. Whatever they sent is what the oldest order was about.
    if (!settledBefore) applied.received.push(...(await settleOldest(tx, invoice.supplierId!, productId, sentBy)));
  } else {
    const boxes = unit === 'box' ? Math.floor(left / perBox!) : 0;
    applied.received.push(...(await settleOrders(tx, { supplierId: invoice.supplierId!, productId, boxes, each: left - boxes * (perBox ?? 0), sentBy })));
  }
}

function notAdded(view: Applied['view'], { productId, productName }: LoadedLine, count: number, why: NotAdded) {
  const same = view.notAdded.find((n) => n.productId === productId && n.why === why);
  if (same) same.count += count;
  else view.notAdded.push({ productId: productId!, name: productName!, count, why });
}

async function settleOldest(tx: Tx, supplierId: string, productId: string, sentBy: { day: string; timeZone: string }): Promise<Applied['received']> {
  const { rows } = await tx.query<Applied['received'][number]>(
    `with oldest as (select l.id, l.qty - l.received as left from order_line l join purchase_order o on o.id = l.order_id join supplier_item i on i.id = l.supplier_item_id
       where o.supplier_id = $1 and i.product_id = $2 and o.state = 'sent' and l.state = 'open' and (o.sent_at at time zone $4)::date <= $3 order by o.sent_at, o.id, l.sort limit 1)
     update order_line l set received = l.qty, state = 'done' from oldest where l.id = oldest.id returning l.id as "lineId", oldest.left as received`,
    [supplierId, productId, sentBy.day, sentBy.timeZone],
  );
  return rows;
}

/** One price for each item and unit. A free sample or something sent back says nothing about the price, whatever is printed there. */
async function savePrices(tx: Tx, app: App, invoice: Loaded, lines: LoadedLine[], { view }: Applied) {
  const best = new Map<string, LoadedLine>();
  for (const line of lines) {
    const { qty, unitPrice, amount } = line;
    if (!line.itemId || line.out || !qty || !unitPrice || !amount || Math.min(qty, unitPrice, amount) < 0) continue;
    const key = `${line.itemId} ${line.unit}`;
    if (qty > (best.get(key)?.qty ?? 0)) best.set(key, line);
  }
  for (const line of best.values()) {
    const before = await lastPrice(tx, line.itemId!);
    const each = eachPrice(line.unitPrice!, line.unit!, line.known?.perBox ?? null);
    const added = await tx.query<{ id: string }>(
      `insert into price_history (supplier_item_id, unit, unit_price, each_price, on_date, source, source_id, created_at)
       select $1, $2, $3, $4, $5, 'invoice', $6, $7 where not exists (select 1 from price_history where supplier_item_id = $1 and unit = $2 and source_id = $6) returning id`,
      [line.itemId, line.unit, line.unitPrice, each, invoice.date, invoice.id, app.now()],
    );
    const after = await lastPrice(tx, line.itemId!);
    if (!before || !after || after.id !== added.rows[0]?.id) continue;
    const change = compare(before, after);
    if (change) view.prices.push({ productId: line.productId, name: line.productName ?? line.name, ...change });
  }
}

interface Price {
  id: string;
  unit: PriceUnit;
  price: Money;
  each: Money | null;
}

async function lastPrice(tx: Tx, itemId: string): Promise<Price | undefined> {
  const { rows } = await tx.query<Price>('select id, unit, unit_price as price, each_price as each from price_history where supplier_item_id = $1 order by on_date desc nulls last, created_at desc limit 1', [itemId]);
  return rows[0];
}

/** By the piece when both can be said so, else in the unit they share. */
function compare(before: Price, after: Price): { unit: PriceUnit; before: Money; after: Money } | null {
  const both = before.each !== null && after.each !== null ? { unit: 'each' as const, before: before.each, after: after.each } : before.unit === after.unit ? { unit: after.unit, before: before.price, after: after.price } : null;
  return both && both.before !== both.after ? both : null;
}
