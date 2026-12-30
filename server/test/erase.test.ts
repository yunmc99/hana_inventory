import { afterAll, beforeEach, expect, test } from 'vitest';
import { inTx } from '../src/db';
import { mergeProducts, undoMerge } from '../src/setup/merge';
import { page } from './fake-reader';
import { testApp, type TestApp } from './helpers';
import { CHIPS, receiving, STICKS } from './receiving';

let t: TestApp;
let r: ReturnType<typeof receiving>;
beforeEach(async () => {
  await t?.close();
  t = await testApp();
  r = receiving(t);
});
afterAll(() => t.close());

const records = async (ids: string[]) => (await t.post('/api/products/records', { ids })).json();
const erase = async (ids: string[], stopRest = false) => {
  const res = await t.post('/api/products/erase', { ids, stopRest });
  return res.statusCode === 200 ? res.json() : [res.statusCode, res.json().code];
};
const there = async (id: string) => (await t.get(`/api/products/${id}`)).statusCode === 200;
const left = async (...tables: string[]) => Promise.all(tables.map(async (table) => (await t.one<{ n: number }>(`select count(*)::int as n from ${table}`)).n));

test('기록이 없는 상품은 거래처 표에서 가져온 상품코드와 가격, 담아 둔 것, 사진까지 지워진다', async () => {
  const id = await r.s.add('새우칩', 3, { barcode: '036000291452' });
  const item = await r.s.sells(id, '가나상사', 200_000);
  await t.db.query(`insert into cart_line (supplier_item_id, qty, unit, updated_at) values ($1, 2, 'box', now())`, [item]);
  await t.db.query(`with f as (insert into file (mime, bytes, sha256) values ('image/jpeg', 'x', '') returning id) update product set photo_id = f.id from f`);
  expect(await records([id])).toEqual([]);
  expect(await erase([id])).toEqual({ erased: 1, stopped: 0 });
  expect(await there(id)).toBe(false);
  expect(await left('product', 'barcode', 'supplier_item', 'price_history', 'cart_line', 'stock_movement', 'pre_receipt', 'file')).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  expect(await left('supplier')).toEqual([1]);
});

test('발주나 invoice에 나온 상품은 몇 번인지 나오고 지워지지 않는다. 고르면 판매 중지된다', async () => {
  const { chips, sticks, chipsItem } = await r.two();
  const wrong = await r.s.add('잘못 넣음');
  await r.s.ordered([[chipsItem, 2]]);
  await r.s.ordered([[chipsItem, 1], [chipsItem, 1]]);
  const invoice = await r.put(page([CHIPS]));
  await r.check(invoice);
  await r.finish(invoice);
  const all = [chips, sticks, wrong];
  expect(await records(all)).toEqual([{ id: chips, orders: 2, invoices: 1 }]);

  expect(await erase([chips])).toEqual([409, 'changed']);
  expect(await erase([chips, wrong])).toEqual({ erased: 1, stopped: 0 });
  expect((await r.product(chips)).stoppedAt).toBeNull();
  expect(await erase([chips, sticks], true)).toEqual({ erased: 1, stopped: 1 });
  expect((await r.product(chips)).stoppedAt).not.toBeNull();
  expect(await Promise.all(all.map(there))).toEqual([true, false, false]);
});

test('아직 확인 중인 invoice에만 나온 상품도 못 지운다. 그 invoice를 지우면 지울 수 있다', async () => {
  const { chips, sticks } = await r.two();
  const invoice = await r.put(page([CHIPS, STICKS]));
  expect(await records([chips, sticks])).toHaveLength(2);
  expect(await erase([chips, sticks])).toEqual([409, 'changed']);
  await r.good(await t.del(`/api/invoices/${invoice}`));
  expect(await erase([chips, sticks])).toEqual({ erased: 2, stopped: 0 });
});

test('재고를 더한 뒤에 거래처 상품을 다른 상품으로 옮겼어도, 재고를 받은 상품은 못 지운다', async () => {
  const { chips, chipsItem } = await r.two();
  const [line] = await r.s.ordered([[chipsItem, 1]]);
  await r.good(await t.post('/api/orders/receive', { lines: [{ lineId: line, qty: 1 }] }));
  const invoice = await r.put(page([CHIPS]));
  await r.check(invoice);
  await r.finish(invoice);
  const other = await r.s.add('다른 것');
  await t.post(`/api/supplier-items/${chipsItem}/move`, { productId: other });
  expect((await records([chips, other])).map((x: { id: string }) => x.id).sort()).toEqual([chips, other].sort());
  expect(await erase([chips, other])).toEqual([409, 'changed']);
});

test('묶은 상품은 묶인 것까지 지워지고, 묶었다가 되돌린 상품도 지워진다', async () => {
  const [a, b, c, d] = [await r.s.add('가', 1, { barcode: '036000291452' }), await r.s.add('나', 2), await r.s.add('다', 3), await r.s.add('라', 4)];
  await r.s.sells(b, '가나상사', 200_000);
  const at = new Date(t.clock.at);
  await inTx(t.db, (tx) => mergeProducts(tx, b, [c], at));
  await inTx(t.db, (tx) => mergeProducts(tx, a, [b], at));
  expect(await erase([a])).toEqual({ erased: 1, stopped: 0 });
  expect(await left('product', 'supplier_item', 'merge_log')).toEqual([1, 0, 0]);

  const e = await r.s.add('마', 5);
  const { mergeId } = await inTx(t.db, (tx) => mergeProducts(tx, d, [e], at));
  await inTx(t.db, (tx) => undoMerge(tx, mergeId, at));
  expect((await t.post('/api/products/erase', { ids: [d], stopRest: false })).statusCode).toBe(200);
  expect((await t.post('/api/products/erase', { ids: [e], stopRest: false })).statusCode).toBe(200);
  expect(await left('product')).toEqual([0]);
});

test('묶인 상품 쪽에 기록이 있어도 못 지운다', async () => {
  const { chips, sticks, sticksItem } = await r.two();
  await r.s.ordered([[sticksItem, 1]]);
  await inTx(t.db, (tx) => mergeProducts(tx, chips, [sticks], new Date(t.clock.at)));
  expect(await records([chips])).toEqual([{ id: chips, orders: 1, invoices: 0 }]);
  expect(await erase([chips])).toEqual([409, 'changed']);
});

test('지우려는 순간에 발주에 들어간 상품은 남는다', async () => {
  const { chips, chipsItem } = await r.two();
  const phone = await t.db.connect();
  await phone.query('begin');
  await phone.query(
    `with o as (insert into purchase_order (supplier_id, via, created_at) select supplier_id, 'phone', now() from supplier_item where id = $1 returning id)
     insert into order_line (order_id, sort, supplier_item_id, name, qty, unit) select id, 0, $1, '새우칩', 1, 'box' from o`,
    [chipsItem],
  );
  const erasing = erase([chips]);
  await new Promise((done) => setTimeout(done, 150));
  await phone.query('commit');
  phone.release();
  expect(await erasing).toEqual([409, 'changed']);
  expect(await there(chips)).toBe(true);
});
