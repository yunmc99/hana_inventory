import { artOf, type HistoryRow, type LineState, type OrderUnit, type ProductDetail, type ProductRow, qtyText, type SupplierItemRow } from '@hana/core';
import type { Db, Tx } from '../db';

const ROW = `p.id, p.name, p.size, c.art, p.photo_id as "photoId", p.category_id as "categoryId", p.sub, p.stock,
  p.per_box as "perBox", p.stopped_at as "stoppedAt"`;

interface DbRow extends Omit<ProductRow, 'art' | 'stoppedAt'> {
  art: string | null;
  stoppedAt: Date | null;
}

const toRow = ({ art, stoppedAt, ...p }: DbRow): ProductRow => ({ ...p, art: artOf(art, p.sub), stoppedAt: stoppedAt?.toISOString() ?? null });

/** `where` is fixed SQL from our own code. Anything a person typed goes in `args`. */
export async function listRows(db: Db | Tx, where: string, args: unknown[]): Promise<ProductRow[]> {
  const { rows } = await db.query<DbRow>(`select ${ROW} from product p left join category c on c.id = p.category_id where ${where}`, args);
  return rows.map(toRow);
}

export async function productDetail(db: Db | Tx, id: string, timeZone: string): Promise<ProductDetail | null> {
  const { rows } = await db.query<DbRow & { price: number | null; countedAt: Date | null; barcodes: string[] }>(
    `select ${ROW}, p.price, p.counted_at as "countedAt", array(select b.raw from barcode b where b.product_id = p.id order by b.key) as barcodes
     from product p left join category c on c.id = p.category_id where p.id = $1`,
    [id],
  );
  if (!rows[0]) return null;
  const { price, countedAt, barcodes, ...row } = rows[0];
  return { ...toRow(row), countedAt: countedAt?.toISOString() ?? null, price, barcodes, items: (await supplierItems(db, [id])).get(id) ?? [], history: await history(db, id, timeZone) };
}

/** One piece of the last price `h` of a supplier item `i`. How many a box holds may have been put right since. */
export const EACH = `case when h.unit = 'box' and i.per_box is not null then round(h.unit_price::numeric / i.per_box)::bigint else h.each_price end`;

/** When the stock of the product `p` was counted or raised by hand, if that was after the order `o` went out. Its goods may be in there already. */
export const COUNTED_SINCE = `(select max(x.at) from (select p.counted_at as at union all select m.created_at from stock_movement m where m.product_id = p.id and m.reason = 'adjust' and m.delta > 0) x where x.at > o.sent_at)`;

/** What every company sells of these products, by product. */
export async function supplierItems(db: Db | Tx, productIds: string[]): Promise<Map<string, SupplierItemRow[]>> {
  const { rows } = await db.query<SupplierItemRow & { productId: string }>(
    `select i.product_id as "productId", i.id, i.supplier_id as "supplierId", s.name as supplier, i.code, i.name, i.size, i.per_box as "perBox", s.status = 'stopped' as stopped,
       (select jsonb_build_object('unit', h.unit, 'unitPrice', h.unit_price, 'eachPrice', ${EACH}, 'date', h.on_date)
        from price_history h where h.supplier_item_id = i.id order by h.on_date desc nulls last, h.created_at desc limit 1) as last
     from supplier_item i join supplier s on s.id = i.supplier_id
     where i.product_id = any($1) order by s.name collate "ko-x-icu", i.name, i.id`,
    [productIds],
  );
  const byProduct = new Map<string, SupplierItemRow[]>();
  for (const { productId, ...item } of rows) byProduct.set(productId, [...(byProduct.get(productId) ?? []), item]);
  return byProduct;
}

/** What was bought and what was ordered, newest first. */
async function history(db: Db | Tx, productId: string, timeZone: string): Promise<HistoryRow[]> {
  type Row = Omit<HistoryRow, 'qtyText' | 'order'> & { lineId: string | null; state: LineState; qty: number | null; left: number; unit: OrderUnit | 'lb'; perBox: number | null; countedAt: Date | null };
  const { rows } = await db.query<Row>(
    `select date, supplier, "eachPrice", kind, "refId", "lineId", state, qty, "left", unit, "perBox", "countedAt" from (
       select h.on_date as date, s.name as supplier, h.each_price as "eachPrice", h.source as kind, h.source_id as "refId", h.created_at as at,
         null::uuid as "lineId", null as state,
         (select sum(l.got)::float8 from invoice_line l where l.invoice_id = h.source_id and l.supplier_item_id = i.id and l.unit = h.unit and not l.out and l.state = 'open') as qty, null::int as "left", h.unit as unit, null::int as "perBox", null::timestamptz as "countedAt"
       from price_history h join supplier_item i on i.id = h.supplier_item_id join supplier s on s.id = i.supplier_id
       where i.product_id = $1 and h.source in ('import', 'invoice')
       union all
       select (o.sent_at at time zone $2)::date, s.name, null, 'order', null, o.sent_at, l.id, l.state, l.qty, greatest(l.qty - l.received, 0), l.unit, coalesce(i.per_box, l.per_box, p.per_box), ${COUNTED_SINCE}
       from order_line l join purchase_order o on o.id = l.order_id join supplier s on s.id = o.supplier_id join supplier_item i on i.id = l.supplier_item_id join product p on p.id = i.product_id
       where p.id = $1 and o.state = 'sent'
     ) events order by date desc nulls last, at desc, "lineId"`,
    [productId, timeZone],
  );
  return rows.map(({ lineId, state, qty, left, unit, perBox, countedAt, ...row }) => ({
    ...row,
    qtyText: qty === null ? '' : qtyText(qty, unit),
    order: lineId && unit !== 'lb' ? { lineId, state, left, unit, perBox, countedAt: countedAt?.toISOString() ?? null } : null,
  }));
}
