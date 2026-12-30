import { artOf, type BoughtRow, type PastDeal, type Picture, qtyText, type StopPreview, type SupplierDetail, type SupplierInput, type SupplierNote, type SupplierRow } from '@hana/core';
import type { Db, Tx } from '../db';
import { AppError } from '../errors';
import { EACH } from '../products/queries';

const COMING = `select count(*)::int from order_line l join purchase_order o on o.id = l.order_id where o.supplier_id = s.id and o.state = 'sent' and l.state = 'open'`;

/** The last price of a supplier item `i`, as `h`. */
const LAST = `left join lateral (select unit, unit_price, each_price, on_date from price_history where supplier_item_id = i.id
  order by on_date desc nulls last, created_at desc limit 1) h on true`;

interface DbRow extends SupplierInput {
  id: string;
  stopped: boolean;
  coming: number;
  came: string | null;
}

/** The supplier dealt with last comes first. Needs the time zone as $1. */
async function supplierRows(db: Db | Tx, timeZone: string, id?: string) {
  const { rows } = await db.query<DbRow>(
    `select * from (
       select s.id, s.name, s.email, s.email_lang as "emailLang", s.phone, s.min_order as "minOrder", s.ship_fee as "shipFee", s.memo, s.status = 'stopped' as stopped, (${COMING}) as coming,
         greatest(
           (select max(h.on_date) from price_history h join supplier_item i on i.id = h.supplier_item_id where i.supplier_id = s.id and h.source <> 'manual'),
           (select max((r.created_at at time zone $1)::date) from pre_receipt r where r.supplier_id = s.id)
         ) as came,
         (select max((o.sent_at at time zone $1)::date) from purchase_order o where o.supplier_id = s.id) as ordered
       from supplier s where $2::uuid is null or s.id = $2
     ) x order by greatest(came, ordered) desc nulls last, name collate "ko-x-icu", id`,
    [timeZone, id ?? null],
  );
  const pictures = await shelf(db, rows.map((r) => r.id));
  return rows.map(({ coming, came, ...r }) => ({ ...r, note: noteOf(r.email, coming, came), pictures: pictures.get(r.id) ?? [] }));
}

const noteOf = (email: string | null, coming: number, date: string | null): SupplierNote =>
  !email ? { kind: 'no_email' } : coming ? { kind: 'coming', count: coming } : { kind: 'last', date };

/** Three products for each company: the latest, but different drawings before the same one again. */
async function shelf(db: Db | Tx, supplierIds: string[]): Promise<Map<string, Picture[]>> {
  const { rows } = await db.query<{ supplierId: string; id: string; art: string | null; sub: string; photoId: string | null }>(
    `select "supplierId", id, art, sub, "photoId" from (
       select *, row_number() over (partition by "supplierId" order by again, on_date desc nulls last, id) as n from (
         select *, row_number() over (partition by "supplierId", coalesce("photoId"::text, art || sub) order by on_date desc nulls last, id) as again from (
           select distinct on (i.supplier_id, p.id) i.supplier_id as "supplierId", p.id, c.art, p.sub, p.photo_id as "photoId", h.on_date
           from supplier_item i join product p on p.id = i.product_id left join category c on c.id = p.category_id ${LAST}
           where i.supplier_id = any($1) and p.status = 'active' order by i.supplier_id, p.id, h.on_date desc nulls last
         ) a
       ) b
     ) d where n <= 3 order by "supplierId", n`,
    [supplierIds],
  );
  const byId = new Map<string, Picture[]>();
  for (const { supplierId, id, art, sub, photoId } of rows) byId.set(supplierId, [...(byId.get(supplierId) ?? []), { id, art: artOf(art, sub), photoId }]);
  return byId;
}

export const supplierList = async (db: Db, timeZone: string): Promise<SupplierRow[]> =>
  (await supplierRows(db, timeZone)).map(({ id, name, stopped, note, pictures }) => ({ id, name, stopped, note, pictures }));

export async function supplierDetail(db: Db, id: string, timeZone: string): Promise<SupplierDetail> {
  const [row] = await supplierRows(db, timeZone, id);
  if (!row) throw new AppError('not_found', '없는 거래처예요.', 404);
  return { ...row, bought: await bought(db, id), past: await past(db, id, timeZone) };
}

async function bought(db: Db, supplierId: string): Promise<BoughtRow[]> {
  const { rows } = await db.query<Omit<BoughtRow, 'art'> & { art: string | null; sub: string }>(
    `select i.id as "itemId", p.id as "productId", coalesce(p.name, i.name) as name, c.art, coalesce(p.sub, '') as sub, p.photo_id as "photoId", i.name as "itemName", i.code,
       coalesce(i.per_box, p.per_box) as "perBox",
       case when h.unit is not null then jsonb_build_object('unit', h.unit, 'unitPrice', h.unit_price, 'eachPrice', ${EACH}, 'date', h.on_date) end as last
     from supplier_item i left join product p on p.id = i.product_id left join category c on c.id = p.category_id ${LAST}
     where i.supplier_id = $1 order by h.on_date desc nulls last, coalesce(p.name, i.name) collate "ko-x-icu", i.id`,
    [supplierId],
  );
  return rows.map(({ art, sub, ...row }) => ({ ...row, art: artOf(art, sub) }));
}

/** Orders by the day they went out, and what was bought by the day of its invoice. */
async function past(db: Db, supplierId: string, timeZone: string): Promise<PastDeal[]> {
  type Line = PastDeal['lines'][number];
  type Row = Pick<PastDeal, 'date' | 'kind' | 'refId'> & Pick<Line, 'id' | 'name' | 'photoId' | 'eachPrice' | 'state'> & { art: string | null; sub: string; qty: number | null; unit: 'box' | 'each' };
  const { rows } = await db.query<Row>(
    `select e.date, e.kind, e."refId", e."eachPrice", e.state, e.qty, e.unit, coalesce(p.id, i.id) as id, coalesce(p.name, i.name) as name, c.art, coalesce(p.sub, '') as sub, p.photo_id as "photoId"
     from (
       select (o.sent_at at time zone $2)::date as date, o.sent_at as at, 'order' as kind, o.id as "refId", l.supplier_item_id as item, l.sort, null::bigint as "eachPrice", l.state, l.qty, l.unit
       from purchase_order o join order_line l on l.order_id = o.id where o.supplier_id = $1 and o.state = 'sent'
       union all
       select h.on_date, null, h.source, h.source_id, h.supplier_item_id, 0, h.each_price, null, null, null
       from price_history h join supplier_item x on x.id = h.supplier_item_id where x.supplier_id = $1 and h.source in ('import', 'invoice')
     ) e join supplier_item i on i.id = e.item left join product p on p.id = i.product_id left join category c on c.id = p.category_id
     order by e.date desc nulls last, e.at desc nulls last, e.kind, e."refId", e.sort, coalesce(p.name, i.name) collate "ko-x-icu", i.id`,
    [supplierId, timeZone],
  );
  const deals: PastDeal[] = [];
  for (const { date, kind, refId, art, sub, qty, unit, ...line } of rows) {
    let deal = deals.at(-1);
    if (!deal || deal.date !== date || deal.kind !== kind || deal.refId !== refId) deals.push((deal = { date, kind, refId, coming: false, lines: [] }));
    deal.lines.push({ ...line, art: artOf(art, sub), qtyText: qty === null ? '' : qtyText(qty, unit) });
    deal.coming ||= line.state === 'open';
  }
  return deals;
}

/** What changes for the shop when it stops buying from a company. */
export async function stopPreview(db: Db, id: string): Promise<StopPreview> {
  const { rows } = await db.query<StopPreview>(
    `with only_here as (
       select p.name from product p where p.status = 'active' and exists (select 1 from supplier_item i where i.product_id = p.id and i.supplier_id = $1)
         and not exists (select 1 from supplier_item i join supplier o on o.id = i.supplier_id where i.product_id = p.id and o.id <> $1 and o.status = 'active')
     )
     select (select count(*)::int from only_here) as "onlyHere", (select name from only_here order by name collate "ko-x-icu" limit 1) as first, (${COMING}) as coming
     from supplier s where s.id = $1`,
    [id],
  );
  if (!rows[0]) throw new AppError('not_found', '없는 거래처예요.', 404);
  return rows[0];
}
