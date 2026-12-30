import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { backup, removeOld, restore } from '../src/backup';
import { connect } from '../src/db';
import { type TestApp, testApp, testDb } from './helpers';

const NOW = new Date(2026, 11, 29, 9);
let t: TestApp;
let dir: string;

beforeAll(async () => {
  t = await testApp();
  const [snack] = (await t.get('/api/categories')).json();
  const { id } = (await t.post('/api/products', { name: '바삭 감자칩', size: '60g', categoryId: snack.id, perBox: 16, barcode: '880000000015', count: 40 })).json();
  await t.post(`/api/products/${id}/stock`, { add: 24 });
  await t.post('/api/products', { name: '포도 젤리', size: '50g', categoryId: snack.id });
  await t.db.query(`with s as (insert into supplier (name, name_key) values ('가나상사', '가나상사') returning id),
    i as (insert into supplier_item (supplier_id, name, size, product_id) select id, '감자칩', '16/60g', $1 from s returning id)
    insert into price_history (supplier_item_id, unit, unit_price, on_date, source) select id, 'box', 160000, '2026-12-01', 'manual' from i`, [id]);
});
afterAll(() => t.close());
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'hana-backup-'));
  return () => rm(dir, { recursive: true });
});

/** The name for a database that is dropped again after the test. */
async function target(use: (name: string, url: string) => Promise<void>) {
  const name = `t_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(t.url);
  url.pathname = `/${name}`;
  await use(name, url.href).finally(() => t.db.query(`drop database if exists ${name} with (force)`));
}

const contents = async (url: string) => {
  const db = connect(url);
  const { rows } = await db.query(`select (select count(*) from product) as products, (select jsonb_object_agg(name, stock) from product) as stock,
    (select count(*) from stock_movement) as changes, (select count(*) from price_history) as prices, (select name from store) as store`);
  await db.end();
  return rows[0];
};

test('자료를 넣고 backup → 새 데이터베이스에 restore → 상품 수, 재고, 가격 기록 수가 같다', async () => {
  const file = await backup(t.url, dir, NOW);
  expect(await readdir(dir)).toEqual(['hana-2026-12-29-0900.dump']);
  await target(async (name, url) => {
    await restore(t.url, file, name);
    expect(await contents(url)).toEqual({ products: 2, stock: { '바삭 감자칩': 64, '포도 젤리': null }, changes: 2, prices: 1, store: '하나마트' });
    expect(await contents(url)).toEqual(await contents(t.url));
  });
});

test('14일보다 오래된 백업 파일만 지운다', async () => {
  const keep = ['hana-2026-12-15-0900.dump', 'hana-2026-12-29-0900.dump', 'hana-2026-01-01-0900.dump.txt', 'invoice-2026-01-01.pdf'];
  for (const name of [...keep, 'hana-2026-12-14-2359.dump', 'hana-2025-12-29-0900.dump']) await writeFile(join(dir, name), '');
  expect((await removeOld(dir, NOW)).sort()).toEqual(['hana-2025-12-29-0900.dump', 'hana-2026-12-14-2359.dump']);
  expect((await readdir(dir)).sort()).toEqual(keep.sort());
});

test('같은 날 다시 백업하면 그날 처음 것과 마지막 것이 남는다', async () => {
  const names = [];
  for (const hour of [9, 13, 18]) names.push(basename(await backup(t.url, dir, new Date(2026, 11, 29, hour))));
  expect(names).toEqual(['hana-2026-12-29-0900.dump', 'hana-2026-12-29-1300.dump', 'hana-2026-12-29-1800.dump']);
  await removeOld(dir, NOW);
  expect((await readdir(dir)).sort()).toEqual(['hana-2026-12-29-0900.dump', 'hana-2026-12-29-1800.dump']);
});

test('상품이 하나도 없는 데이터베이스는 백업하지 않는다. 데이터베이스를 잃은 뒤에 좋은 백업을 덮으면 안 된다', async () => {
  const good = await readFile(await backup(t.url, dir, NOW));
  const { url, drop } = await testDb();
  await expect(backup(url, dir, NOW)).rejects.toThrow('상품이 하나도 없어서');
  await drop();
  expect(await readdir(dir)).toEqual(['hana-2026-12-29-0900.dump']);
  expect(await readFile(join(dir, 'hana-2026-12-29-0900.dump'))).toEqual(good);
});

test('백업이 안 되면 반쯤 쓴 파일이 남지 않고, 그날 먼저 받은 백업도 그대로 있다', async () => {
  await writeFile(join(dir, 'hana-2026-12-29-0900.dump'), 'earlier');
  const nowhere = new URL(t.url);
  nowhere.pathname = '/no_such_database';
  await expect(backup(nowhere.href, dir, NOW)).rejects.toThrow('no_such_database');
  expect(await readdir(dir)).toEqual(['hana-2026-12-29-0900.dump']);
});

test('이미 있는 데이터베이스에는 되살리지 않는다', async () => {
  const file = await backup(t.url, dir, NOW);
  await expect(restore(t.url, file, new URL(t.url).pathname.slice(1))).rejects.toThrow('이미 있습니다');
  expect(await contents(t.url)).toMatchObject({ products: 2 });
});

test('망가진 백업이면 반쯤 채운 데이터베이스를 남기지 않는다', async () => {
  const file = join(dir, 'hana-2026-12-29.dump');
  await writeFile(file, 'not a backup');
  await target(async (name) => {
    await expect(restore(t.url, file, name)).rejects.toThrow();
    expect((await t.db.query('select 1 from pg_database where datname = $1', [name])).rowCount).toBe(0);
  });
});
