import { eachPrice, type FromInvoice, type Money, parsePerBox, stockCount, type Unit } from '@hana/core';
import type { Db } from '../db';

/** What an invoice of the last 60 days says about a barcode, on a case or on a piece. A person decides whether it is right. */
export async function fromInvoice(db: Db, key: string, now: Date): Promise<{ line: FromInvoice; productId: string | null } | null> {
  type Row = Pick<FromInvoice, 'lineId' | 'name' | 'size' | 'supplier'> & { productId: string | null; unit: Unit | null; unitPrice: Money | null; qty: number | null; lbCount: number | null; perBox: number | null };
  const { rows } = await db.query<Row>(
    `select l.id as "lineId", l.name, l.size, coalesce(s.name, v.supplier_name) as supplier, i.product_id as "productId", l.unit, l.unit_price as "unitPrice",
       coalesce(l.got, l.qty)::float8 as qty, l.lb_count as "lbCount", i.per_box as "perBox"
     from invoice_line l join invoice v on v.id = l.invoice_id left join supplier s on s.id = v.supplier_id left join supplier_item i on i.id = l.supplier_item_id
     where (l.barcode_key = $1 or ($1 ~ '^\\d{14}$' and l.barcode_key ~ '^\\d{14}$' and substr(l.barcode_key, 2, 12) = substr($1, 2, 12)))
       and l.kind = 'item' and l.state <> 'drop' and v.created_at > $2::timestamptz - interval '60 days'
     order by v.created_at desc, l.id limit 1`,
    [key, now],
  );
  if (!rows[0]) return null;
  const { productId, unit, unitPrice, qty, lbCount, ...line } = rows[0];
  const perBox = line.perBox ?? parsePerBox(line.size ?? '');
  return {
    productId,
    line: {
      lineId: line.lineId,
      name: line.name,
      size: line.size,
      supplier: line.supplier,
      eachPrice: unitPrice !== null && unit ? eachPrice(unitPrice, unit, perBox) : null,
      count: qty !== null && unit ? stockCount({ got: qty, unit, perBox, lbCount }) : null,
    },
  };
}
