import { artOf, type HistoryRow, type ProductDetail, type ProductRow, type SupplierItemRow } from '@hana/core';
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

export async function productDetail(db: Db | Tx, id: string): Promise<ProductDetail | null> {
  const { rows } = await db.query<DbRow & { price: number | null; countedAt: Date | null; barcodes: string[] }>(
    `select ${ROW}, p.price, p.counted_at as "countedAt", array(select b.raw from barcode b where b.product_id = p.id order by b.key) as barcodes
     from product p left join category c on c.id = p.category_id where p.id = $1`,
    [id],
  );
  if (!rows[0]) return null;
  const { price, countedAt, barcodes, ...row } = rows[0];
  return { ...toRow(row), countedAt: countedAt?.toISOString() ?? null, price, barcodes, items: (await supplierItems(db, [id])).get(id) ?? [], history: await history(db, id) };
}

/** What every company sells of these products, by product. */
export async function supplierItems(db: Db | Tx, productIds: string[]): Promise<Map<string, SupplierItemRow[]>> {
  const { rows } = await db.query<SupplierItemRow & { productId: string }>(
    `select i.product_id as "productId", i.id, i.supplier_id as "supplierId", s.name as supplier, i.code, i.name, i.size, i.per_box as "perBox", s.status = 'stopped' as stopped,
       (select jsonb_build_object('unit', h.unit, 'unitPrice', h.unit_price, 'eachPrice', h.each_price, 'date', h.on_date)
        from price_history h where h.supplier_item_id = i.id order by h.on_date desc nulls last, h.created_at desc limit 1) as last
     from supplier_item i join supplier s on s.id = i.supplier_id
     where i.product_id = any($1) order by s.name collate "ko-x-icu", i.name, i.id`,
    [productIds],
  );
  const byProduct = new Map<string, SupplierItemRow[]>();
  for (const { productId, ...item } of rows) byProduct.set(productId, [...(byProduct.get(productId) ?? []), item]);
  return byProduct;
}

async function history(db: Db | Tx, productId: string): Promise<HistoryRow[]> {
  const { rows } = await db.query<HistoryRow>(
    `select h.on_date as date, s.name as supplier, '' as "qtyText", h.each_price as "eachPrice", h.source as kind, false as open, h.source_id as "refId"
     from price_history h join supplier_item i on i.id = h.supplier_item_id join supplier s on s.id = i.supplier_id
     where i.product_id = $1 and h.source in ('import', 'invoice')
     order by h.on_date desc nulls last, h.created_at desc`,
    [productId],
  );
  return rows;
}
