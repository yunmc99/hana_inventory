import { randomUUID } from 'node:crypto';
import type { ProductInput } from '@hana/core';
import { type Db, inTx, type Tx } from '../server/src/db';
import { createProduct } from '../server/src/products/create';
import { refreshSearch } from '../server/src/products/search';

const DAY = 86_400_000;

/** [category, sub, name, size, count (null: never counted), per box, barcodes] */
type Goods = [string, string, string, string, number | null, number | null, string[]];
const GOODS: Goods[] = [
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
type Bought = [string, string, string, number, number];
const BOUGHT: Bought[] = [
  ['가나상사', '얼큰 라면', '40/120g', 8_500, 12],
  ['다라유통', '얼큰 라면', '40/120g', 8_900, 30],
  ['가나상사', '바삭 새우칩', '20/75g', 11_000, 9],
];

/** What the import leaves for a person to sort out: products that may be the same one, most of them not counted. */
const ALIKE: Goods[][] = [
  [
    ['라면과 국수', '봉지라면', '매콤 우동', '480g', null, 8, []],
    ['라면과 국수', '봉지라면', '매콤 우동 멀티', '480g', null, 8, []],
    ['라면과 국수', '봉지라면', '매콤 우동 컵', '86g', null, 12, []],
  ],
  [
    ['음료', '탄산과 주스', '레몬 탄산', '355ml', 12, 24, []],
    ['음료', '탄산과 주스', '레몬 탄산수', '355ml', 8, 24, []],
    ['음료', '탄산과 주스', '레몬 탄산 제로', '355ml', null, 24, ['8800000000329']],
  ],
];

const ALIKE_BOUGHT: Bought[] = [
  ['가나상사', '매콤 우동', '8/4/120g', 9_200, 20],
  ['다라유통', '매콤 우동 멀티', '8/4/120g', 9_000, 25],
  ['다라유통', '매콤 우동 컵', '12/86g', 8_100, 25],
];

async function addGoods(tx: Tx, goods: Goods[], now: Date): Promise<Map<string, string>> {
  const { rows } = await tx.query<{ id: string; name: string }>('select id, name from category');
  const categories = new Map(rows.map((c) => [c.name, c.id]));
  const products = new Map<string, string>();
  for (const [category, sub, name, size, count, perBox, [barcode, ...more]] of goods) {
    const input: ProductInput = { name, size, sub, perBox, categoryId: categories.get(category)!, ...(barcode && { barcode }), ...(count !== null && { count }) };
    const id = await createProduct(tx, input, now);
    products.set(name, id);
    for (const raw of more) await tx.query('insert into barcode (key, raw, product_id) values ($1, $2, $3)', [raw.padStart(14, '0'), raw, id]);
  }
  return products;
}

async function addPrices(tx: Tx, products: Map<string, string>, bought: Bought[], now: Date) {
  for (const [supplier, name, size, price, days] of bought) {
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
}

/** Adds the goods for the tests of the first days. */
export async function seedAlike(db: Db) {
  const now = new Date();
  await inTx(db, async (tx) => {
    const products = new Map<string, string>();
    for (const [sort, goods] of ALIKE.entries()) {
      const made = await addGoods(tx, goods, now);
      for (const [name, id] of made) products.set(name, id);
      await tx.query('insert into group_suggestion (product_ids, sort) values ($1, $2)', [[...made.values()], sort]);
    }
    await addPrices(tx, products, ALIKE_BOUGHT, now);
  });
}

/** [supplier, email]. What they ask for the three products that run low: two companies, two companies, and one whose price nobody knows. */
const COMPANIES: [string, string | null][] = [['가나상사', 'order@gana.example'], ['다라유통', 'order@dara.example'], ['마바식품', 'order@maba.example'], ['사아상회', null]];
const OFFERS: Bought[] = [
  ['다라유통', '바삭 새우칩', '20/75g', 13_000, 40],
  ['다라유통', '초코 막대과자', '40/47g', 9_000, 12],
  ['마바식품', '초코 막대과자', '40/47g', 9_500, 5],
  ['자차푸드', '배 주스', '72/238ml', 6_000, 14],
  ['자차푸드', '바삭 감자칩', '16/60g', 12_500, 14],
];
/** Bought for the shop itself, so no product belongs to it. */
const SUPPLIES = ['비닐 봉투 큰 것', '비닐 봉투 작은 것', '영수증 종이', '포장 테이프'];

/** Adds companies that can be sent an order. */
export async function seedOrder(db: Db) {
  const now = new Date();
  await inTx(db, async (tx) => {
    const { rows } = await tx.query<{ id: string; name: string }>('select id, name from product');
    const products = new Map(rows.map((p) => [p.name, p.id]));
    await addPrices(tx, products, OFFERS, now);
    for (const [name, email] of COMPANIES) await tx.query('insert into supplier (name, name_key, email) values ($1, $1, $2) on conflict (name_key) do update set email = excluded.email', [name, email]);
    for (const [i, name] of SUPPLIES.entries())
      await tx.query(`insert into supplier_item (supplier_id, code, code_key, name, size) select id, $1, $1, $2, '' from supplier where name = '자차푸드'`, [`BAG${i + 1}`, name]);
    await tx.query(
      `insert into supplier_item (supplier_id, code, code_key, name, size, per_box, product_id) select id, 'BIG1', 'BIG1', '얼큰라면)큰사발', '16/114g', 16, $1 from supplier where name = '사아상회'`,
      [products.get('얼큰 라면 큰사발')],
    );
    await refreshSearch(tx, products.get('얼큰 라면 큰사발')!);
  });
}

/** The made-up shop that every browser test starts with. */
export async function seed(db: Db) {
  const now = new Date();
  await inTx(db, async (tx) => {
    const products = await addGoods(tx, GOODS, now);
    await addPrices(tx, products, BOUGHT, now);
  });
}
