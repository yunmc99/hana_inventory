import type { CartData } from '@hana/core';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { testApp, type TestApp } from './helpers';
import { shop } from './shop';

const DAY = 86_400_000;
let t: TestApp;
let s: ReturnType<typeof shop>;
beforeAll(async () => {
  t = await testApp();
  s = shop(t);
});
beforeEach(() => t.db.query('truncate product, supplier cascade'));
afterAll(() => t.close());

const start = async () => expect((await t.post('/api/cart/start')).statusCode).toBe(200);
const put = async (productId: string, supplierItemId: string, qty: number, unit = 'box') => {
  const res = await t.put(`/api/cart/${productId}`, { supplierItemId, qty, unit });
  expect(res.statusCode, res.body).toBe(200);
};
const cart = async (): Promise<CartData> => (await t.get('/api/cart')).json();
const lines = async () => (await cart()).suppliers.flatMap((c) => c.lines.map((l) => `${c.supplier} ${l.name} ${l.qty}${l.unit}`));

test('부족한 상품을 기본 고르기로 채우고, start를 두 번 해도 내가 바꾼 수량은 그대로', async () => {
  const [a, b] = [await s.add('새우칩'), await s.add('감자칩')];
  const item = await s.sells(a, '가나상사', 220_000);
  await s.sells(b, '가나상사', 180_000);
  await s.sells(b, '다라유통', 170_000);
  await s.add('살 곳 없음');
  await start();
  expect(await lines()).toEqual(['가나상사 새우칩 1box', '다라유통 감자칩 1box']);
  await put(a, item, 3);
  await start();
  expect(await lines()).toEqual(['가나상사 새우칩 3box', '다라유통 감자칩 1box']);
  expect((await s.dashboard()).low.find((p) => p.id === a)!.pick).toEqual({ supplierItemId: item, qty: 3, unit: 'box' });
});

test('거래처를 바꾸면 전에 고른 거래처에서는 빠진다', async () => {
  const a = await s.add('새우칩');
  await s.sells(a, '가나상사', 200_000);
  const other = await s.sells(a, '다라유통', 220_000);
  await start();
  await put(a, other, 2);
  expect(await lines()).toEqual(['다라유통 새우칩 2box']);
});

test('0박스로 내린 상품은 start를 다시 해도 0으로 남고, 다음 날에는 다시 권한다', async () => {
  const a = await s.add('새우칩');
  const item = await s.sells(a, '가나상사', 220_000);
  await start();
  await put(a, item, 0);
  await start();
  expect(await lines()).toEqual([]);
  expect((await s.dashboard()).low[0]!.pick).toEqual({ supplierItemId: item, qty: 0, unit: 'box' });
  t.clock.add(DAY);
  expect((await s.dashboard()).low[0]!.pick).toMatchObject({ qty: 1 });
  await start();
  expect(await lines()).toEqual(['가나상사 새우칩 1box']);
});

test('앱이 채운 것은 그 사이 물건이 들어왔으면 빠지고, 내가 담은 것은 남는다', async () => {
  const [a, b] = [await s.add('새우칩'), await s.add('감자칩')];
  await s.sells(a, '가나상사', 220_000);
  const mine = await s.sells(b, '가나상사', 180_000);
  await start();
  await put(b, mine, 2);
  for (const id of [a, b]) await t.post(`/api/products/${id}/stock`, { set: 50 });
  await start();
  expect(await lines()).toEqual(['가나상사 감자칩 2box']);
});

test('거래처별로 나뉘고 합계는 마지막 가격으로 센다. 가격을 모르는 줄은 unknownPrices로 센다', async () => {
  const [a, b, c, d] = [await s.add('새우칩'), await s.add('감자칩'), await s.add('배추'), await s.add('포도 젤리')];
  await put(a, await s.sells(a, '가나상사', 220_000, { perBox: 20, date: '2026-10-17' }), 2);
  await put(b, await s.sells(b, '가나상사', 180_000, { perBox: 10 }), 5, 'each');
  await put(c, await s.sells(c, '가나상사', 9_000, { unit: 'lb' }), 1);
  await put(d, await s.sells(d, '다라유통', null), 1);
  const { suppliers } = await cart();
  expect(suppliers.map((x) => [x.supplier, x.total, x.unknownPrices, x.lines.map((l) => l.cost)])).toEqual([
    ['가나상사', 2 * 220_000 + 5 * 18_000, 1, [18_000, null, 220_000]],
    ['다라유통', 0, 1, [null]],
  ]);
  expect(suppliers[0]!.lines[2]).toMatchObject({ productId: a, name: '새우칩', costDate: '2026-10-17', perBox: 20 });
});

test('최소 주문 $300, 담은 것 $210 → short $90. 채우면 null', async () => {
  const a = await s.add('새우칩');
  const item = await s.sells(a, '가나상사', 2_100_000);
  await s.supplier('가나상사', { minOrder: 3_000_000, email: 'order@gana.example' });
  await put(a, item, 1);
  expect((await cart()).suppliers[0]).toMatchObject({ total: 2_100_000, short: 900_000, minOrder: 3_000_000, email: 'order@gana.example' });
  await put(a, item, 2);
  expect((await cart()).suppliers[0]).toMatchObject({ short: null });
});

test('담은 뒤에 상품을 중지하면 목록에서 빠지고 dropped에 "판매 중지"', async () => {
  const a = await s.add('새우칩');
  await put(a, await s.sells(a, '가나상사', 220_000), 1);
  await t.post(`/api/products/${a}/stop`);
  expect(await cart()).toMatchObject({ suppliers: [], dropped: [{ name: '새우칩', why: '판매 중지' }] });
});

test('담은 뒤에 거래처를 중지하면 dropped에 "거래 중지"이고, 살 곳이 또 있으면 같은 수량으로 그곳에 담는다', async () => {
  const [a, b] = [await s.add('새우칩'), await s.add('감자칩')];
  await put(a, await s.sells(a, '가나상사', 220_000), 1);
  await put(b, await s.sells(b, '가나상사', 180_000), 2);
  await s.sells(b, '다라유통', 190_000);
  await t.db.query(`update supplier set status = 'stopped' where name = '가나상사'`);
  expect(await cart()).toMatchObject({
    suppliers: [],
    dropped: [
      { name: '감자칩', why: '거래 중지' },
      { name: '새우칩', why: '거래 중지' },
    ],
  });
  expect((await s.dashboard()).low.map((p) => p.offers.length)).toEqual([1, 0]);
  // How much was wanted stays. Where it goes now is said, once.
  expect((await t.post('/api/cart/start')).json()).toEqual({ moved: [{ name: '감자칩', supplier: '다라유통' }] });
  expect(await lines()).toEqual(['다라유통 감자칩 2box']);
  expect((await cart()).dropped).toEqual([{ name: '새우칩', why: '거래 중지' }]);
  expect((await t.post('/api/cart/start')).json()).toEqual({ moved: [] });
  expect(await lines()).toEqual(['다라유통 감자칩 2box']);
});

test('부족하지 않은 상품도 담을 수 있다', async () => {
  const a = await s.add('새우칩', 500);
  await put(a, await s.sells(a, '가나상사', 220_000), 10);
  expect(await lines()).toEqual(['가나상사 새우칩 10box']);
});

test('담을 수 없는 것은 이유를 말한다', async () => {
  const [a, b] = [await s.add('새우칩'), await s.add('감자칩')];
  const item = await s.sells(a, '가나상사', 220_000);
  const put = (id: string, body: object) => t.put(`/api/cart/${id}`, { supplierItemId: item, qty: 1, unit: 'box', ...body });
  expect((await put(b, {})).json().message).toBe('이 상품을 안 파는 거래처예요. 다시 골라 주세요.');
  expect((await put(a, { qty: -1 })).statusCode).toBe(400);
  expect((await put(a, { qty: 1.5 })).statusCode).toBe(400);
  expect((await put(a, { unit: 'lb' })).statusCode).toBe(400);
  await t.db.query(`update supplier set status = 'stopped'`);
  expect((await put(a, {})).json().message).toBe('거래를 중지한 거래처예요.');
  await t.post(`/api/products/${a}/stop`);
  expect((await put(a, {})).json().message).toBe('판매를 중지한 상품이에요.');
});

test('두 휴대폰이 동시에 다른 거래처로 담아도 한 줄만 남는다', async () => {
  const a = await s.add('새우칩');
  const items = await Promise.all(['가나상사', '다라유통', '마바식품'].map((c) => s.sells(a, c, 220_000)));
  await Promise.all([start(), ...items.map((item) => put(a, item, 2)), start()]);
  expect(await lines()).toHaveLength(1);
});
