import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { backup, removeOld, restore } from '../src/backup';
import { connect, type Db, inTx } from '../src/db';
import { migrate } from '../src/migrate';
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

const contents = async (url: string) => {
  const db = connect(url);
  const { rows } = await db.query(`select (select count(*) from product) as products, (select jsonb_object_agg(name, stock) from product) as stock,
    (select count(*) from stock_movement) as changes, (select count(*) from price_history) as prices, (select name from store) as store`);
  await db.end();
  return rows[0];
};

/** Another shop's database, where a backup is put back. */
async function elsewhere(use: (url: string, db: Db) => Promise<void>) {
  const { url, db, drop } = await testDb();
  await db.query(`insert into product (name) values ('쓰던 것')`);
  await use(url, db).finally(drop);
}
const names = async (db: Db) => (await db.query<{ name: string }>('select name from product order by name')).rows.map((r) => r.name);

test('자료를 넣고 backup → restore → 상품 수, 재고, 가격 기록 수가 같다', async () => {
  const file = await backup(t.url, dir, NOW);
  expect(await readdir(dir)).toEqual(['hana-2026-12-29-0900.dump']);
  await elsewhere(async (url) => {
    await restore(url, file, NOW);
    expect(await contents(url)).toEqual({ products: 2, stock: { '바삭 감자칩': 64, '포도 젤리': null }, changes: 2, prices: 1, store: '하나마트' });
    expect(await contents(url)).toEqual(await contents(t.url));
  });
});

test('되살리면 쓰던 것은 다른 이름으로 남고, 그 이름을 주면 돌아간다', async () => {
  const file = await backup(t.url, dir, NOW);
  await elsewhere(async (url, db) => {
    const aside = await restore(url, file, NOW);
    expect(aside).toBe('before_20261229_090000');
    expect(await names(db)).toEqual(['바삭 감자칩', '포도 젤리']);
    // The server goes on with it, and so does the next backup.
    expect(await migrate(db)).toEqual([]);
    await backup(url, dir, new Date(2026, 11, 29, 10));

    expect(await restore(url, aside, new Date(2026, 11, 29, 11))).toBe('before_20261229_110000');
    expect(await names(db)).toEqual(['쓰던 것']);
    await expect(restore(url, aside, new Date(2026, 11, 29, 12))).rejects.toThrow(`"${aside}" does not exist`);
    expect(await names(db)).toEqual(['쓰던 것']);
  });
});

test('Supabase처럼 남의 표가 같이 있어도 우리 것만 백업하고, 인터넷에 열린 역할은 우리 표를 못 읽는다', async () => {
  await elsewhere(async (url, db) => {
    await db.query(`do $$ begin create role anon; exception when duplicate_object or unique_violation then null; end $$`);
    await db.query('create schema auth; create table auth.users (id int); grant usage on schema public to anon; grant all on all tables in schema public to anon');
    await db.query(`delete from schema_migration where name = '007_only_our_server.sql'`);
    expect(await migrate(db)).toEqual(['007_only_our_server.sql']);

    const read = () => inTx(db, async (tx) => (await tx.query('set local role anon'), tx.query('select email from public.store')));
    await expect(read()).rejects.toThrow('permission denied for schema public');
    const file = await backup(url, dir, NOW);
    await db.query('drop schema auth cascade');
    await restore(url, file, NOW);
    expect((await db.query(`select 1 from pg_namespace where nspname = 'auth'`)).rowCount).toBe(0);
    await expect(read()).rejects.toThrow('permission denied for schema public');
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

test('망가진 백업이면 쓰던 것이 그대로 있다', async () => {
  const file = join(dir, 'hana-2026-12-29.dump');
  await writeFile(file, 'not a backup');
  await elsewhere(async (url, db) => {
    await expect(restore(url, file, NOW)).rejects.toThrow();
    await expect(restore(url, join(dir, 'no-such.dump'), NOW)).rejects.toThrow('no-such.dump');
    expect(await names(db)).toEqual(['쓰던 것']);
    expect((await db.query(`select 1 from pg_namespace where nspname like 'before_%'`)).rowCount).toBe(0);
  });
});

test('되살리는 동안에도 켜져 있는 서버는 표를 계속 본다', async () => {
  const file = await backup(t.url, dir, NOW);
  await elsewhere(async (url, db) => {
    let busy = true;
    const asking = (async () => {
      let times = 0;
      for (; busy; times++) await db.query('select 1 from store');
      return times;
    })();
    asking.catch(() => {});
    await restore(url, file, NOW).finally(() => (busy = false));
    expect(await asking).toBeGreaterThan(0);
    expect(await names(db)).toEqual(['바삭 감자칩', '포도 젤리']);
  });
});

test('되살리다가 중간에 막히면 아무것도 바뀌지 않는다', async () => {
  let file = '';
  await elsewhere(async (url, db) => {
    // A table that cannot be made where this function is missing.
    await db.query('create schema far; create function far.one() returns int language sql as $$ select 1 $$; create table zz (n int default far.one())');
    file = await backup(url, dir, NOW);
  });
  await elsewhere(async (url, db) => {
    await db.query(`update product set name = '아직 있는 것'`);
    await expect(restore(url, file, NOW)).rejects.toThrow('far');
    expect(await names(db)).toEqual(['아직 있는 것']);
    expect((await db.query(`select 1 from pg_namespace where nspname like 'before_%'`)).rowCount).toBe(0);
  });
});
