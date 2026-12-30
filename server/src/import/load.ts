import { barcodeKey, codeKey, eachPrice, guessCategory, nameKey, parsePerBox, pieceSize, type PriceUnit, similarity, tidyName, toMoney } from '@hana/core';
import { addFirstCategories } from '../categories/routes';
import { type Db, inTx, type Tx } from '../db';
import { createProduct } from '../products/create';
import { refreshSearch } from '../products/search';
import type { Book, Line } from './read-workbook';

export interface ImportReport {
  rows: number;
  products: number;
  items: number;
  prices: number;
  /** Rows that were there from an earlier run. */
  already: number;
  /** Groups joined without asking, because the barcode is the very same. */
  joined: number;
  /** Groups a person has to look at. */
  groups: number;
  noCategory: string[];
  /** Rows without an order unit. They are read as boxes. */
  noUnit: number[];
  /** One barcode on products with quite different names. Nobody got it. */
  sharedBarcodes: { barcode: string; names: string[] }[];
  skipped: { row: number; reason: string }[];
}

const UNITS: Record<string, PriceUnit> = { CS: 'box', CASE: 'box', BOX: 'box', BX: 'box', BAG: 'box', EA: 'each', EACH: 'each', LB: 'lb', POUND: 'lb' };
/** Names less alike than this under one barcode are a mistake in the table. */
const ALIKE = 0.3;

class DryRun extends Error {}

/** Loads the supplier table. Running it again adds only what is new and never touches what a person changed. */
export async function importWorkbook(db: Db, book: Book, at: Date, dry = false): Promise<ImportReport> {
  let report: ImportReport | undefined;
  await inTx(db, async (tx) => {
    report = await load(tx, book, at);
    if (dry) throw new DryRun();
  }).catch((e) => {
    if (!(e instanceof DryRun)) throw e;
  });
  return report!;
}

const memberKey = (supplier: string, code: string) => `${nameKey(supplier)}|${codeKey(code)}`;

async function load(tx: Tx, book: Book, at: Date): Promise<ImportReport> {
  const report: ImportReport = { rows: 0, products: 0, items: 0, prices: 0, already: 0, joined: 0, groups: 0, noCategory: [], noUnit: [], sharedBarcodes: [], skipped: [] };
  const categories = await loadCategories(tx);
  const suppliers = await loadSuppliers(tx, book.lines);
  const known = await loadItems(tx);

  /** Rows that end up as one product share a `same` value. */
  const sure = new Map(book.groups.filter((g) => g.sure).flatMap((g) => g.members.map((m) => [memberKey(m.supplier, m.code), g.key] as const)));
  const same = (line: Line) => (line.code && sure.get(memberKey(line.supplier, line.code))) || `row ${line.row}`;

  const lines = book.lines.flatMap((line) => {
    report.rows++;
    const name = line.ko || line.en;
    const unit = line.unit ? UNITS[line.unit.toUpperCase()] : 'box';
    const reason = !name ? '이름이 없음' : !line.supplier ? '거래처가 없음' : !unit ? `모르는 발주단위: ${line.unit}` : null;
    if (reason) {
      report.skipped.push({ row: line.row, reason });
      return [];
    }
    if (!line.unit) report.noUnit.push(line.row);
    const supplierId = suppliers.get(nameKey(line.supplier))!;
    const code = line.code && codeKey(line.code) ? line.code : null;
    return [{ ...line, name, unit: unit!, code, supplierId, same: same(line), key: itemKey(supplierId, code, name, line.size), tidy: tidyName(name) }];
  });

  const { mistaken, sharing } = sharedBarcodes(lines);
  for (const key of mistaken) report.sharedBarcodes.push({ barcode: key, names: sharing.get(key)!.map((l) => l.name) });

  const productOf = new Map<string, string>();
  const productOfCode = new Map<string, string>();
  const joined = new Set<string>();
  for (const line of lines) {
    let item = known.get(line.key);
    if (item) {
      report.already++;
    } else {
      const perBox = parsePerBox(line.size);
      let productId = productOf.get(line.same);
      if (productId) {
        joined.add(line.same);
      } else {
        const guess = guessCategory(line.ko, line.en, line.frozen);
        const category = guess && categories.get(nameKey(guess.category));
        if (!category) report.noCategory.push(line.tidy);
        const sub = category && guess.sub && category.subs.includes(guess.sub) ? guess.sub : '';
        productId = await createProduct(tx, { name: line.tidy, size: pieceSize(line.size), categoryId: category?.id ?? null, sub, perBox }, at);
        report.products++;
      }
      const { rows } = await tx.query<{ id: string }>(
        `insert into supplier_item (supplier_id, code, code_key, name, name_en, size, per_box, product_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [line.supplierId, line.code, line.code && codeKey(line.code), line.name, line.en || null, line.size, perBox, productId],
      );
      item = { id: rows[0]!.id, productId };
      known.set(line.key, item);
      report.items++;
      await refreshSearch(tx, productId);
      const key = line.gtin && barcodeKey(line.gtin);
      if (key && !mistaken.has(key)) {
        await tx.query('insert into barcode (key, raw, product_id) values ($1, $2, $3) on conflict do nothing', [key, line.gtin, productId]);
      }
    }
    if (item.productId) {
      productOf.set(line.same, item.productId);
      if (line.code) productOfCode.set(memberKey(line.supplier, line.code), item.productId);
    }
    report.prices += await addPrice(tx, item.id, line, at);
  }
  report.joined = joined.size;

  const asked: string[][] = [];
  const ask = async (key: string, productIds: string[]) => {
    const ids = [...new Set(productIds)];
    if (ids.length < 2 || asked.some((a) => ids.every((id) => a.includes(id)))) return;
    asked.push(ids);
    const added = await tx.query(
      'insert into group_suggestion (key, product_ids, sort) values ($1, $2, (select coalesce(max(sort), 0) + 1 from group_suggestion)) on conflict do nothing',
      [key, ids],
    );
    report.groups += added.rowCount ?? 0;
  };
  for (const g of book.groups) await ask(g.key, g.members.flatMap((m) => productOfCode.get(memberKey(m.supplier, m.code)) ?? []));
  for (const [key, users] of sharing) if (!mistaken.has(key)) await ask(`barcode ${key}`, users.flatMap((l) => productOf.get(l.same) ?? []));
  return report;
}

/** Barcodes that stand on rows which are not surely one product, and those among them that must be mistakes. */
function sharedBarcodes<L extends { gtin: string | null; same: string; name: string }>(lines: L[]) {
  const users = new Map<string, L[]>();
  for (const line of lines) {
    if (!line.gtin) continue;
    const key = barcodeKey(line.gtin);
    users.set(key, [...(users.get(key) ?? []), line]);
  }
  const sharing = new Map([...users].filter(([, all]) => new Set(all.map((l) => l.same)).size > 1));
  const mistaken = new Set([...sharing].filter(([, all]) => all.some((l) => similarity(all[0]!.name, l.name) < ALIKE)).map(([key]) => key));
  return { sharing, mistaken };
}

const itemKey = (supplierId: string, code: string | null, name: string, size: string) =>
  code ? `${supplierId}|code|${codeKey(code)}` : `${supplierId}|name|${nameKey(name)}|${size}`;

async function loadItems(tx: Tx) {
  const { rows } = await tx.query<{ id: string; supplier_id: string; code: string | null; name: string; size: string; product_id: string | null }>(
    'select id, supplier_id, code, name, size, product_id from supplier_item',
  );
  return new Map(rows.map((i) => [itemKey(i.supplier_id, i.code, i.name, i.size), { id: i.id, productId: i.product_id }]));
}

async function loadCategories(tx: Tx) {
  if (!(await tx.query('select 1 from category limit 1')).rowCount) await addFirstCategories(tx);
  const { rows } = await tx.query<{ id: string; name_key: string; subs: string[] }>('select id, name_key, subs from category');
  return new Map(rows.map((c) => [c.name_key, c]));
}

async function loadSuppliers(tx: Tx, lines: Line[]) {
  for (const name of new Set(lines.map((l) => l.supplier).filter(Boolean))) {
    await tx.query('insert into supplier (name, name_key) values ($1, $2) on conflict do nothing', [name, nameKey(name)]);
  }
  const { rows } = await tx.query<{ id: string; name_key: string }>('select id, name_key from supplier');
  return new Map(rows.map((s) => [s.name_key, s.id]));
}

async function addPrice(tx: Tx, itemId: string, line: Omit<Line, 'unit'> & { unit: PriceUnit }, at: Date): Promise<number> {
  const price = line.price ? toMoney(line.price) : null;
  if (!price) return 0;
  // For goods sold by weight the table repeats the price of a pound as the price of one.
  const written = line.unit !== 'lb' && line.each ? toMoney(line.each) : null;
  const each = eachPrice(price, line.unit, parsePerBox(line.size)) ?? written;
  const added = await tx.query(
    `insert into price_history (supplier_item_id, unit, unit_price, each_price, on_date, source, created_at)
     select $1, $2, $3, $4, $5::date, 'import', $6
     where not exists (select 1 from price_history where supplier_item_id = $1 and source = 'import' and unit_price = $3 and on_date is not distinct from $5::date)`,
    [itemId, line.unit, price, each, line.date, at],
  );
  return added.rowCount ?? 0;
}
