import { codeKey, foldCode, lineAmount, nameKey, PRICE_JUMP, type Money, type Unit } from '@hana/core';
import type { Tx } from '../db';

interface Item {
  id: string;
  code: string | null;
  name: string;
  size: string;
  unit: Unit | null;
  price: Money | null;
}

interface Line {
  id: string;
  code: string | null;
  name: string;
  size: string | null;
  unit: Unit | null;
  price: Money | null;
  qty: number | null;
  amount: Money | null;
  unsure: string[];
}

const sameName = (x: { name: string; size: string | null }) => nameKey(`${x.name} ${x.size ?? ''}`);

/** Finds what the company sells in the lines nobody has recognized yet, on every invoice of it that is being checked, and in those that were put off. */
export async function matchLines(tx: Tx, supplierId: string) {
  const { rows: lines } = await tx.query<Line>(
    `select l.id, l.code, l.name, l.size, l.unit, l.unit_price as price, l.qty::float8 as qty, l.amount, l.unsure from invoice_line l join invoice v on v.id = l.invoice_id
     where v.supplier_id = $1 and (v.state = 'checking' or v.state = 'done' and l.state = 'later') and l.kind = 'item' and l.supplier_item_id is null`,
    [supplierId],
  );
  if (!lines.length) return;
  const { rows: items } = await tx.query<Item>(
    `select i.id, i.code, i.name, i.size, h.unit, h.unit_price as price from supplier_item i
       left join lateral (select unit, unit_price from price_history h where h.supplier_item_id = i.id order by h.on_date desc nulls last, h.created_at desc limit 1) h on true
     where i.supplier_id = $1`,
    [supplierId],
  );
  const byCode = new Map(items.flatMap((i) => (i.code ? [[codeKey(i.code), i] as const] : [])));
  const looksLike = new Map<string, Item[]>();
  for (const i of items) if (i.code) looksLike.set(foldCode(i.code), [...(looksLike.get(foldCode(i.code)) ?? []), i]);
  const byName = new Map(items.filter((i) => !i.code).map((i) => [sameName(i), i]));

  for (const line of lines) {
    const alike = line.code ? (looksLike.get(foldCode(line.code)) ?? []) : [];
    // An O and a 0 look the same on a photo. With two codes like that, a person has to choose.
    const item = line.code ? (byCode.get(codeKey(line.code)) ?? (alike.length === 1 ? alike[0] : undefined)) : byName.get(sameName(line));
    if (!item) continue;
    // Three numbers that fit together, one of them from the last invoice: that is no guess any more.
    const { qty, amount } = line;
    const price = line.price ?? (item.price && qty && amount && (!line.unit || line.unit === item.unit) && lineAmount(qty, item.price) === amount ? item.price : null);
    // For about the same money they have always sold one unit of it. When the paper seems to say another one, somebody has to look.
    const usual = item.price && price && Math.abs(price - item.price) < PRICE_JUMP * item.price ? item.unit : null;
    const doubt = usual && line.unit && usual !== line.unit;
    const unsure = line.unsure.filter((part) => !(part === 'unit' && usual) && !(part === 'unitPrice' && price && !line.price));
    await tx.query('update invoice_line set supplier_item_id = $2, code = coalesce($3, code), code_key = coalesce($4, code_key), unit = $5, unit_price = $6, unsure = $7 where id = $1', [
      line.id,
      item.id,
      item.code,
      item.code && codeKey(item.code),
      line.unit ?? usual,
      price,
      doubt ? [...unsure, 'unit'] : unsure,
    ]);
  }
}
