import { codeKey, type DashboardData, nameKey, type OrderUnit, type PriceUnit } from '@hana/core';
import { expect } from 'vitest';
import { inTx } from '../src/db';
import { refreshSearch } from '../src/products/search';
import type { TestApp } from './helpers';

/** Short ways to put goods, suppliers and orders into a test shop. */
export const shop = (t: TestApp) => {
  let codes = 0;
  const day = () => new Date(t.clock.at).toISOString().slice(0, 10);

  async function add(name: string, stock: number | null = 3, more: object = {}): Promise<string> {
    t.clock.add(1000);
    const res = await t.post('/api/products', { name, ...(stock !== null && { count: stock }), ...more });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().id;
  }

  async function supplier(name: string, more: { email?: string; minOrder?: number } = {}): Promise<string> {
    const { id } = await t.one<{ id: string }>(
      `insert into supplier (name, name_key, email, min_order) values ($1, $2, $3, $4)
       on conflict (name_key) do update set email = coalesce(excluded.email, supplier.email), min_order = coalesce(excluded.min_order, supplier.min_order) returning id`,
      [name, nameKey(name), more.email ?? null, more.minOrder ?? null],
    );
    return id;
  }

  /** The company sells it. `price` null: nobody knows for how much. */
  async function sells(productId: string, company: string, price: number | null, more: { unit?: PriceUnit; perBox?: number | null; name?: string; nameEn?: string; size?: string; code?: string | null; date?: string } = {}): Promise<string> {
    const { unit = 'box', perBox = 20, name = '상품', nameEn = null, size = '', code = `C${++codes}`, date = day() } = more;
    const supplierId = await supplier(company);
    return inTx(t.db, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        'insert into supplier_item (supplier_id, code, code_key, name, name_en, size, per_box, product_id) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id',
        [supplierId, code, code && codeKey(code), name, nameEn, size, perBox, productId],
      );
      const { id } = rows[0]!;
      if (price !== null) {
        const each = unit === 'each' ? price : unit === 'box' && perBox ? Math.round(price / perBox) : null;
        await tx.query(`insert into price_history (supplier_item_id, unit, unit_price, each_price, on_date, source, created_at) values ($1, $2, $3, $4, $5, 'import', $6)`, [
          id,
          unit,
          price,
          each,
          date,
          new Date(t.clock.at),
        ]);
      }
      await refreshSearch(tx, productId);
      return id;
    });
  }

  /** An order that already went out. Answers with the ids of its lines. */
  async function ordered(items: [itemId: string, qty: number, unit?: OrderUnit][], at = new Date(t.clock.at)): Promise<string[]> {
    const { rows } = await t.db.query<{ id: string }>(
      `insert into purchase_order (supplier_id, state, via, created_at, tried_at, sent_at) select supplier_id, 'sent', 'phone', $2, $2, $2 from supplier_item where id = $1 returning id`,
      [items[0]![0], at],
    );
    const lines: string[] = [];
    for (const [sort, [item, qty, unit = 'box']] of items.entries()) {
      const line = await t.one<{ id: string }>(
        `insert into order_line (order_id, sort, supplier_item_id, name, size, qty, unit, per_box) select $1, $2, id, name, size, $4, $5, per_box from supplier_item where id = $3 returning id`,
        [rows[0]!.id, sort, item, qty, unit],
      );
      lines.push(line.id);
    }
    return lines;
  }

  const dashboard = async (): Promise<DashboardData> => {
    const res = await t.get('/api/dashboard');
    expect(res.statusCode, res.body).toBe(200);
    return res.json();
  };
  const low = async () => (await dashboard()).low.map((p) => p.name);
  const coming = async () => (await dashboard()).coming.flatMap((o) => o.lines.map((l) => `${l.name} ${l.left}/${l.qty}`));

  return { add, supplier, sells, ordered, dashboard, low, coming };
};
