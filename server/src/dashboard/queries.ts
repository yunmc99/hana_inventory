import { artOf, type Choice, type ComingLine, type ComingOrder, type DashboardData, LOW, type LowRow, rankOffers } from '@hana/core';
import type { Db, Tx } from '../db';
import { COUNTED_SINCE, listRows, supplierItems } from '../products/queries';

/** Ordered, and not here yet. An order counts only once it went out. */
export const OPEN_LINE = `select 1 from order_line l join purchase_order o on o.id = l.order_id join supplier_item i on i.id = l.supplier_item_id
  where i.product_id = p.id and l.state = 'open' and o.state = 'sent'`;

/** Whether a moment is on the same day as now, by the shop's calendar. Needs now as $1 and the time zone as $2. */
export const TODAY = (column: string) => `(${column} at time zone $2)::date = ($1::timestamptz at time zone $2)::date`;

export async function lowRows(db: Db | Tx, now: Date, timeZone: string): Promise<LowRow[]> {
  const products = await listRows(
    db,
    `p.status = 'active' and p.stock <= ${LOW} and not exists (${OPEN_LINE}) order by p.stock, p.name collate "ko-x-icu", p.id`,
    [],
  );
  const ids = products.map((p) => p.id);
  const items = await supplierItems(db, ids);
  const picked = await picks(db, now, timeZone);
  const out = await outOfStock(db, ids);
  return products.map((p) => {
    const offers = rankOffers(items.get(p.id) ?? []);
    const first = offers[0]?.item;
    return { ...p, offers, pick: picked.get(p.id) ?? (first ? { supplierItemId: first.id, qty: 1, unit: 'box' } : null), lastOut: out.has(p.id) };
  });
}

/** What is in the draft, by product. "Not today" ends with the day. */
async function picks(db: Db | Tx, now: Date, timeZone: string): Promise<Map<string, Choice>> {
  const { rows } = await db.query<Choice & { productId: string }>(
    `select i.product_id as "productId", l.supplier_item_id as "supplierItemId", l.qty, l.unit
     from cart_line l join supplier_item i on i.id = l.supplier_item_id join supplier s on s.id = i.supplier_id
     where s.status = 'active' and (l.qty > 0 or ${TODAY('l.updated_at')}) order by l.updated_at, i.id`,
    [now, timeZone],
  );
  return new Map(rows.map(({ productId, ...choice }) => [productId, choice]));
}

/** Products whose latest order came to nothing because the company had none. */
async function outOfStock(db: Db | Tx, productIds: string[]): Promise<Set<string>> {
  const { rows } = await db.query<{ productId: string }>(
    `select "productId" from (
       select distinct on (i.product_id) i.product_id as "productId", l.state
       from order_line l join purchase_order o on o.id = l.order_id join supplier_item i on i.id = l.supplier_item_id
       where i.product_id = any($1) and o.state = 'sent' order by i.product_id, o.sent_at desc, l.id
     ) latest where state = 'out'`,
    [productIds],
  );
  return new Set(rows.map((r) => r.productId));
}

export async function comingOrders(db: Db | Tx, now: Date, timeZone: string): Promise<ComingOrder[]> {
  type Row = Omit<ComingOrder, 'lines' | 'sentAt'> & { sentAt: Date } & Omit<ComingLine, 'art' | 'countedAt'> & { art: string | null; sub: string; countedAt: Date | null };
  const { rows } = await db.query<Row>(
    `select o.id as "orderId", o.supplier_id as "supplierId", s.name as supplier, o.sent_at as "sentAt",
       ($1::timestamptz at time zone $2)::date - (o.sent_at at time zone $2)::date as days,
       l.id as "lineId", p.id as "productId", p.name, p.size, c.art, p.sub, p.photo_id as "photoId", l.qty, l.qty - l.received as "left", l.unit, coalesce(i.per_box, l.per_box, p.per_box) as "perBox",
       ${COUNTED_SINCE} as "countedAt"
     from purchase_order o join supplier s on s.id = o.supplier_id join order_line l on l.order_id = o.id
       join supplier_item i on i.id = l.supplier_item_id join product p on p.id = i.product_id left join category c on c.id = p.category_id
     where o.state = 'sent' and l.state = 'open' order by o.sent_at desc, o.id, l.sort`,
    [now, timeZone],
  );
  const orders = new Map<string, ComingOrder>();
  for (const { orderId, supplierId, supplier, sentAt, days, art, sub, countedAt, ...line } of rows) {
    if (!orders.has(orderId)) orders.set(orderId, { orderId, supplierId, supplier, sentAt: sentAt.toISOString(), days, lines: [] });
    orders.get(orderId)!.lines.push({ ...line, art: artOf(art, sub), countedAt: countedAt?.toISOString() ?? null });
  }
  return [...orders.values()];
}

export const dashboard = async (db: Db, now: Date, timeZone: string): Promise<DashboardData> => ({
  low: await lowRows(db, now, timeZone),
  coming: await comingOrders(db, now, timeZone),
});
