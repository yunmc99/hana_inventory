import { randomUUID } from 'node:crypto';
import type { ProductInput } from '@hana/core';
import { type Db, inTx } from '../server/src/db';
import { createProduct } from '../server/src/products/create';
import { refreshSearch } from '../server/src/products/search';

const DAY = 86_400_000;

/** [category, sub, name, size, count (null: never counted), per box, barcodes] */
const GOODS: [string, string, string, string, number | null, number | null, string[]][] = [
  ['과자', '스낵', '바삭 새우칩', '75g', 3, 20, ['8800000000114']],
  ['과자', '스낵', '바삭 감자칩', '60g', 64, 16, ['8800000000121']],
  ['과자', '초콜릿', '초코 막대과자', '47g', 0, 40, ['8800000000138']],
  ['과자', '쿠키와 빵', '초코 파이', '12개입', 24, null, ['8800000000145']],
  ['과자', '사탕과 젤리', '포도 젤리', '50g', null, null, []],
  // 8800000000213 and 036000291452 are the same noodles in an old and a new package.
  ['라면과 국수', '봉지라면', '얼큰 라면', '120g', 84, 40, ['8800000000213', '036000291452']],
  ['라면과 국수', '봉지라면', '얼큰 라면 큰사발', '114g', 5, 16, ['8800000000220']],
  ['음료', '탄산과 주스', '배 주스', '238ml', 1240, 72, ['8800000000312']],
];

/** [supplier, product, size, unit price in 1/10000 dollar for one piece, days ago] */
const BOUGHT: [string, string, string, number, number][] = [
  ['가나상사', '얼큰 라면', '40/120g', 8_500, 12],
  ['다라유통', '얼큰 라면', '40/120g', 8_900, 30],
  ['가나상사', '바삭 새우칩', '20/75g', 11_000, 9],
];

/** The made-up shop that every browser test starts with. */
export async function seed(db: Db) {
  const now = new Date();
  await inTx(db, async (tx) => {
    const { rows } = await tx.query<{ id: string; name: string }>('select id, name from category');
    const categories = new Map(rows.map((c) => [c.name, c.id]));
    const products = new Map<string, string>();
    for (const [category, sub, name, size, count, perBox, [barcode, ...more]] of GOODS) {
      const input: ProductInput = { name, size, sub, perBox, categoryId: categories.get(category)!, ...(barcode && { barcode }), ...(count !== null && { count }) };
      const id = await createProduct(tx, input, now);
      products.set(name, id);
      for (const raw of more) await tx.query('insert into barcode (key, raw, product_id) values ($1, $2, $3)', [raw.padStart(14, '0'), raw, id]);
    }
    for (const [supplier, name, size, price, days] of BOUGHT) {
      const { rows: s } = await tx.query<{ id: string }>(
        'insert into supplier (name, name_key) values ($1, $1) on conflict (name_key) do update set name = excluded.name returning id',
        [supplier],
      );
      const code = randomUUID().slice(0, 6);
      const { rows: item } = await tx.query<{ id: string }>(
        'insert into supplier_item (supplier_id, code, code_key, name, size, per_box, product_id) values ($1, $2, $2, $3, $4, $5, $6) returning id',
        [s[0]!.id, code, name, size, Number(size.split('/')[0]), products.get(name)],
      );
      await tx.query(
        `insert into price_history (supplier_item_id, unit, unit_price, each_price, on_date, source, created_at) values ($1, 'each', $2, $2, $3, 'import', $4)`,
        [item[0]!.id, price, new Date(now.getTime() - days * DAY), now],
      );
      await refreshSearch(tx, products.get(name)!);
    }
  });
}
