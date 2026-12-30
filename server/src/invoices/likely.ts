import { type AlikeProduct, eachPrice, type LikeView, type Money, parsePerBox, rankAlike, type Unit } from '@hana/core';
import type { Db, Tx } from '../db';
import { EACH, listRows } from '../products/queries';

interface Unknown {
  id: string;
  code: string | null;
  name: string;
  size: string | null;
  barcodeKey: string | null;
  unit: Unit | null;
  unitPrice: Money | null;
}

/** For lines whose code we do not know: the products they may be, by what every company calls them, what they cost and how they are packed. */
export async function likely(db: Db | Tx, supplierId: string, lines: Unknown[], codesOnPaper: string[], ordered: Set<string>): Promise<Map<string, LikeView[]>> {
  if (!lines.length) return new Map();
  const { rows } = await db.query<Omit<AlikeProduct, 'ordered'>>(
    `select p.id, p.size, array_prepend(p.name, coalesce(array_agg(n.name) filter (where n.name is not null), '{}')) as names,
       array(select b.key from barcode b where b.product_id = p.id) as barcodes,
       coalesce(array_agg(distinct i.code) filter (where i.supplier_id = $1 and i.code is not null), '{}') as codes,
       coalesce(array_agg(distinct last.each) filter (where last.each is not null), '{}') as "eachPrices",
       coalesce(array_agg(distinct i.per_box) filter (where i.per_box is not null), '{}') as "perBox"
     from product p left join supplier_item i on i.product_id = p.id
       left join lateral unnest(array[i.name, i.name_en]) n(name) on true
       left join lateral (select ${EACH} as each from price_history h where h.supplier_item_id = i.id order by h.on_date desc nulls last, h.created_at desc limit 1) last on true
     where p.status = 'active' group by p.id`,
    [supplierId],
  );
  const products: AlikeProduct[] = rows.map((p) => ({ ...p, eachPrices: p.eachPrices.map(Number), ordered: ordered.has(p.id) }));
  const found = lines.map((l) => ({
    id: l.id,
    like: rankAlike({ ...l, barcode: l.barcodeKey, eachPrice: l.unitPrice && l.unit && eachPrice(l.unitPrice, l.unit, parsePerBox(l.size ?? '')), codesOnPaper }, products),
  }));
  const shown = new Map((await listRows(db, 'p.id = any($1)', [found.flatMap((f) => f.like.map((p) => p.id))])).map((p) => [p.id, p]));
  return new Map(found.map(({ id, like }) => [id, like.map((p) => ({ product: shown.get(p.id)!, why: p.why, sizeDiffers: p.sizeDiffers }))]));
}
