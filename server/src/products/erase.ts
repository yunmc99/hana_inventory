import type { ProductRecords } from '@hana/core';
import type { Db, Tx } from '../db';

/** Each product with everything that was joined into it, which is one product to the person. */
const FAMILY = `with recursive family as (
  select id as root, id from product where id = any($1) and status <> 'merged'
  union all select f.root, p.id from family f join product p on p.merged_into = f.id
)`;

/**
 * The products that orders or invoices speak of. An item may have moved to another product after its goods came in,
 * so what was put into the stock counts too.
 */
export async function recordsOf(db: Db | Tx, ids: string[]): Promise<ProductRecords[]> {
  const { rows } = await db.query<ProductRecords>(
    `${FAMILY}, record as (
       select f.root, l.order_id, null::uuid as invoice_id from family f join supplier_item i on i.product_id = f.id join order_line l on l.supplier_item_id = i.id
       union select f.root, l.order_id, null from family f join pre_receipt r on r.product_id = f.id join order_line l on l.id = r.line_id
       union select f.root, null, l.invoice_id from family f join supplier_item i on i.product_id = f.id join invoice_line l on l.supplier_item_id = i.id
       union select f.root, null, l.invoice_id from family f join stock_movement m on m.product_id = f.id join invoice_line l on l.id = m.ref
     )
     select root as id, count(order_id)::int as orders, count(invoice_id)::int as invoices from record group by root order by root`,
    [ids],
  );
  return rows;
}

/** Deletes the products that no order and no invoice speaks of, with all that is known about them. `kept` are the others. */
export async function eraseThese(tx: Tx, ids: string[]): Promise<{ erased: string[]; kept: string[] }> {
  await tx.query(`select 1 from product where id = any($1) order by id for update`, [ids]);
  const { rows } = await tx.query<{ root: string; id: string }>(`${FAMILY} select root, id from family`, [ids]);
  // An order that is being written right now holds the item. Afterwards it is one of the records.
  await tx.query('select 1 from supplier_item where product_id = any($1) order by id for update', [rows.map((p) => p.id)]);
  const kept = (await recordsOf(tx, ids)).map((p) => p.id);
  const gone = rows.filter((p) => !kept.includes(p.root));
  const all = [gone.map((p) => p.id)];
  await tx.query('delete from cart_line where supplier_item_id in (select id from supplier_item where product_id = any($1))', all);
  await tx.query('delete from price_history where supplier_item_id in (select id from supplier_item where product_id = any($1))', all);
  await tx.query('delete from supplier_item where product_id = any($1)', all);
  await tx.query('delete from barcode where product_id = any($1)', all);
  await tx.query('delete from stock_movement where product_id = any($1)', all);
  await tx.query('delete from pre_receipt where product_id = any($1)', all);
  await tx.query('delete from merge_log where keep_id = any($1)', all);
  const photos = await tx.query<{ photo_id: string }>('delete from product where id = any($1) returning photo_id', all);
  await tx.query('delete from file where id = any($1)', [photos.rows.map((p) => p.photo_id).filter(Boolean)]);
  return { erased: gone.filter((p) => p.id === p.root).map((p) => p.id), kept };
}
