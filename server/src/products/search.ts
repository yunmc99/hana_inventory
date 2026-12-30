import { barcodeKey, codeKey, nameKey, type ProductRow, sameSize, similarity } from '@hana/core';
import type { Db, Tx } from '../db';
import { listRows } from './queries';

/**
 * Rebuilds the text a product is found by: its own name and size, then what every supplier calls
 * it in Korean and English. Call it whenever one of those changes.
 */
export async function refreshSearch(tx: Tx, productId: string) {
  const { rows } = await tx.query<{ name: string; size: string; items: string[] }>(
    `select p.name, p.size,
       array(select i.name || ' ' || coalesce(i.name_en, '') from supplier_item i where i.product_id = p.id order by i.id) as items
     from product p where p.id = $1`,
    [productId],
  );
  if (!rows[0]) return;
  const { name, size, items } = rows[0];
  const keys = new Set([nameKey(`${name}${size}`), ...items.map(nameKey)]);
  await tx.query('update product set search_key = $2 where id = $1', [productId, [...keys].join(' ')]);
}

/** Every word has to be somewhere in the product's names. A barcode, its last digits, a supplier code or a category also work. */
export async function search(db: Db, q: string): Promise<ProductRow[]> {
  const words = q.split(/\s+/).map(nameKey).filter(Boolean);
  if (!words.length) return [];
  const whole = words.join('');
  const digits = /^\d{4,}$/.test(whole) ? whole : null;
  return listRows(
    db,
    `p.status = 'active' and (
       p.search_key like all($1)
       or c.name_key = $2 or replace(p.sub, ' ', '') = $2
       or exists (select 1 from barcode b where b.product_id = p.id and (b.key = $3 or b.key like '%' || $4))
       or exists (select 1 from supplier_item i where i.product_id = p.id and starts_with(i.code_key, $5))
     )
     order by case when split_part(p.search_key, ' ', 1) = $2 or lower(replace(p.name, ' ', '')) = $2 then 0
                   when starts_with(p.search_key, $2) then 1
                   when p.search_key like all($1) then 2 else 3 end,
              p.name collate "ko-x-icu", p.id
     limit 50`,
    [words.map((w) => `%${w}%`), whole, barcodeKey(q), digits, codeKey(q)],
  );
}

const ALIKE = 0.3;

/** The products whose names, or whose supplier's names for them, look most like this one. */
export async function similar(db: Db, name: string, size: string): Promise<ProductRow[]> {
  const { rows } = await db.query<{ id: string; size: string; names: string[] }>(
    `select p.id, p.size, array_prepend(p.name, array(select i.name from supplier_item i where i.product_id = p.id)) as names
     from product p where p.status = 'active'`,
  );
  const best = rows
    .map((p) => ({ id: p.id, score: Math.max(...p.names.map((n) => similarity(name, n))) - (sameSize(size, p.size) ? 0 : 0.1) }))
    .filter((p) => p.score >= ALIKE)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((p) => p.id);
  return listRows(db, 'p.id = any($1) order by array_position($1, p.id)', [best]);
}
