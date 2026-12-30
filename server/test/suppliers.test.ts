import type { SupplierDetail, SupplierRow } from '@hana/core';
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

const list = async (): Promise<SupplierRow[]> => (await t.get('/api/suppliers')).json();
const one = async (id: string): Promise<SupplierDetail> => {
  const res = await t.get(`/api/suppliers/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
};
const add = (body: object) => t.post('/api/suppliers', body);
const message = async (res: Promise<{ statusCode: number; json: () => { message: string } }>) => [(await res).statusCode, (await res).json().message];
const price = (item: string, body: object) => (t.clock.add(1000), t.put(`/api/supplier-items/${item}/price`, body));
const last = async (productId: string) => (await t.get(`/api/products/${productId}`)).json().items[0].last;

test('최근에 거래한 곳이 위. note는 이메일 없음, 오는 중 n가지, 마지막 입고 날짜 순으로 하나', async () => {
  const [a, b] = [await s.add('새우칩'), await s.add('감자칩')];
  await s.supplier('새 거래처', { email: 'a@new.example' });
  await s.supplier('가나상사', { email: 'a@gana.example' });
  await s.sells(a, '가나상사', 220_000, { date: '2026-12-01' });
  await s.sells(b, '가나상사', 220_000, { date: '2026-12-20' });
  await s.supplier('다라유통', { email: 'a@dara.example' });
  const items = [await s.sells(a, '다라유통', 220_000, { date: '2026-10-01' }), await s.sells(b, '다라유통', 220_000, { date: '2026-10-01' })];
  await s.ordered([[items[0]!, 1], [items[1]!, 1]], new Date('2026-12-26T18:00:00Z'));
  await s.sells(b, '마바식품', 220_000, { date: '2026-12-24' });
  expect((await list()).map((r) => [r.name, r.note, r.stopped])).toEqual([
    ['다라유통', { kind: 'coming', count: 2 }, false],
    ['마바식품', { kind: 'no_email' }, false],
    ['가나상사', { kind: 'last', date: '2026-12-20' }, false],
    ['새 거래처', { kind: 'last', date: null }, false],
  ]);
});

test('invoice 없이 받은 날도 마지막 입고 날짜이고, 거래 중지한 곳은 stopped로 나온다', async () => {
  const a = await s.add('새우칩');
  const id = await s.supplier('가나상사', { email: 'a@gana.example' });
  const [line] = await s.ordered([[await s.sells(a, '가나상사', 220_000, { date: '2026-12-01' }), 1]]);
  await t.post('/api/orders/receive', { lines: [{ lineId: line, qty: 1 }] });
  expect((await list())[0]!.note).toEqual({ kind: 'last', date: '2026-12-29' });
  await t.post(`/api/suppliers/${id}/stop`);
  expect(await list()).toMatchObject([{ name: '가나상사', stopped: true }]);
});

test('박스에는 요즘 산 상품 셋이 서로 다른 그림부터 보인다', async () => {
  const { json } = await t.get('/api/categories');
  const [snack, drink] = ['과자', '음료'].map((name) => json().find((c: { name: string }) => c.name === name).id);
  const make = async (name: string, categoryId: string, date: string) => {
    const id = await s.add(name, 3, { categoryId });
    await s.sells(id, '가나상사', 220_000, { date });
    return id;
  };
  await make('옛 과자', snack, '2026-01-01');
  const cola = await make('콜라', drink, '2026-05-01');
  const [older, newer] = [await make('새우칩', snack, '2026-06-01'), await make('감자칩', snack, '2026-07-01')];
  expect((await list())[0]!.pictures.map((p) => p.id)).toEqual([newer, cola, older]);
});

test('이름이 비면, 띄어쓰기만 다른 같은 이름이면, 이메일이 틀리면 저장을 막는다', async () => {
  const res = await add({ name: ' 가나 상사 ', email: ' Order@Gana.example ', memo: '화요일에 배송' });
  expect(res.statusCode, res.body).toBe(200);
  const { id } = res.json();
  expect(await one(id)).toMatchObject({ name: '가나 상사', email: 'order@gana.example', emailLang: 'ko', phone: null, minOrder: null, shipFee: null, memo: '화요일에 배송', stopped: false, bought: [], past: [] });
  expect(await message(add({ name: '  ' }))).toEqual([400, '이름을 적어 주세요.']);
  expect(await message(add({ name: '--' }))).toEqual([400, '이름을 적어 주세요.']);
  expect(await message(add({ name: '가나상사' }))).toEqual([409, '이미 있는 거래처예요.']);
  expect(await message(add({ name: '다라유통', email: 'order@' }))).toEqual([400, '이메일 주소를 다시 봐 주세요. 예: order@company.com']);
  const other = (await add({ name: '다라유통' })).json().id;
  expect(await message(t.patch(`/api/suppliers/${other}`, { name: '가나상사' }))).toEqual([409, '이미 있는 거래처예요.']);
  expect((await t.patch(`/api/suppliers/${other}`, { name: '다라 유통' })).statusCode).toBe(200);
  expect(await message(t.patch(`/api/suppliers/${crypto.randomUUID()}`, { name: '마바식품' }))).toEqual([404, '없는 거래처예요.']);
});

test('최소 주문과 배송비는 비워 둘 수 있고, 고친 것만 바뀐다', async () => {
  const { id } = (await add({ name: '가나상사', minOrder: 3_000_000, shipFee: 250_000, phone: '201-555-0100', emailLang: 'en' })).json();
  expect(await one(id)).toMatchObject({ minOrder: 3_000_000, shipFee: 250_000, phone: '201-555-0100', emailLang: 'en' });
  await t.patch(`/api/suppliers/${id}`, { minOrder: null, email: 'a@gana.example' });
  expect(await one(id)).toMatchObject({ minOrder: null, shipFee: 250_000, email: 'a@gana.example', phone: '201-555-0100' });
  await t.patch(`/api/suppliers/${id}`, { email: '', phone: ' ' });
  expect(await one(id)).toMatchObject({ email: null, phone: null });
  expect((await t.patch(`/api/suppliers/${id}`, { minOrder: -1 })).statusCode).toBe(400);
});

test('산 상품은 최근에 산 것부터. 상품 이름과 invoice 이름이 같이 나오고, 상품이 없는 줄도 나온다', async () => {
  const [a, b] = [await s.add('새우칩', 3, { perBox: 24 }), await s.add('감자칩')];
  const old = await s.sells(a, '가나상사', 220_000, { date: '2026-10-17', name: '새우깡 24입', code: 'NS1', perBox: null });
  const recent = await s.sells(b, '가나상사', 9_000, { date: '2026-11-14', unit: 'lb', name: 'POTATO', code: 'P9' });
  const never = await s.sells(b, '가나상사', null, { name: '봉투', code: null });
  await t.db.query('update supplier_item set product_id = null where id = $1', [never]);
  const { bought } = await one(await s.supplier('가나상사'));
  expect(bought).toEqual([
    { itemId: recent, productId: b, name: '감자칩', art: 'bag', photoId: null, itemName: 'POTATO', code: 'P9', perBox: 20, last: { unit: 'lb', unitPrice: 9_000, eachPrice: null, date: '2026-11-14' } },
    { itemId: old, productId: a, name: '새우칩', art: 'bag', photoId: null, itemName: '새우깡 24입', code: 'NS1', perBox: 24, last: { unit: 'box', unitPrice: 220_000, eachPrice: null, date: '2026-10-17' } },
    { itemId: never, productId: null, name: '봉투', art: 'bag', photoId: null, itemName: '봉투', code: null, perBox: 20, last: null },
  ]);
});

test('지난 거래에 발주와 산 날이 새것부터 나오고, 오는 중인 발주가 표시된다', async () => {
  const [a, b] = [await s.add('새우칩'), await s.add('감자칩')];
  const items = [await s.sells(a, '가나상사', 220_000, { date: '2026-12-01' }), await s.sells(b, '가나상사', 100_000, { date: '2026-12-01' })];
  // 8 in the evening on the 26th in the shop.
  const [l1, l2] = await s.ordered([[items[0]!, 2], [items[1]!, 3, 'each']], new Date('2026-12-27T03:00:00Z'));
  const [gone] = await s.ordered([[items[0]!, 1]], new Date('2025-12-10T20:00:00Z'));
  await t.post(`/api/orders/lines/${gone}/out`);
  const id = await s.supplier('가나상사');
  expect((await one(id)).past).toMatchObject([
    { date: '2026-12-26', kind: 'order', coming: true, lines: [{ name: '새우칩', qtyText: '2박스', eachPrice: null, state: 'open' }, { name: '감자칩', qtyText: '3개', state: 'open' }] },
    { date: '2026-12-01', kind: 'import', coming: false, refId: null, lines: [{ name: '감자칩', qtyText: '', eachPrice: 5_000, state: null }, { name: '새우칩', eachPrice: 11_000 }] },
    { date: '2025-12-10', kind: 'order', coming: false, lines: [{ name: '새우칩', qtyText: '1박스', state: 'out' }] },
  ]);
  await t.post(`/api/orders/lines/${l1}/close`);
  await t.post('/api/orders/receive', { lines: [{ lineId: l2, qty: 3, counted: false }] });
  expect((await one(id)).past[0]).toMatchObject({ coming: false, lines: [{ state: 'closed' }, { state: 'done' }] });
});

test('가격을 고치면 price_history에 source manual이 쌓이고 마지막 가격이 바뀐다. 옛 기록은 남는다', async () => {
  const a = await s.add('새우칩');
  const item = await s.sells(a, '가나상사', 220_000, { perBox: 20, date: '2026-12-20' });
  const res = await price(item, { unit: 'box', price: 240_000, perBox: 24 });
  expect(res.statusCode, res.body).toBe(200);
  expect(await last(a)).toEqual({ unit: 'box', unitPrice: 240_000, eachPrice: 10_000, date: '2026-12-29' });
  expect((await one(await s.supplier('가나상사'))).bought[0]).toMatchObject({ perBox: 24 });
  expect((await t.db.query('select source, unit_price from price_history order by created_at, source')).rows).toEqual(
    expect.arrayContaining([{ source: 'import', unit_price: 220_000 }, { source: 'manual', unit_price: 240_000 }]),
  );
  // It is not something the shop bought.
  expect((await t.get(`/api/products/${a}`)).json().history).toHaveLength(1);
  expect((await one(await s.supplier('가나상사'))).past).toHaveLength(1);
});

test('고친 가격은 되돌릴 수 있다. 그 뒤에 또 바뀌었으면 못 되돌린다', async () => {
  const a = await s.add('새우칩');
  const item = await s.sells(a, '가나상사', 220_000, { perBox: 20, date: '2026-12-20' });
  const { priceId, perBox } = (await price(item, { unit: 'box', price: 24, perBox: 2 })).json();
  expect(perBox).toBe(20);
  expect((await t.post(`/api/supplier-items/${item}/price/undo`, { priceId, perBox })).statusCode).toBe(200);
  expect(await last(a)).toMatchObject({ unitPrice: 220_000, eachPrice: 11_000 });
  // Nobody has said that a box holds 20.
  expect(await t.one('select per_box, per_box_ok from supplier_item')).toEqual({ per_box: 20, per_box_ok: false });
  expect((await one(await s.supplier('가나상사'))).bought[0]).toMatchObject({ perBox: 20 });
  const first = (await price(item, { unit: 'box', price: 100_000, perBox: 20 })).json();
  await price(item, { unit: 'box', price: 200_000, perBox: 20 });
  expect(await message(t.post(`/api/supplier-items/${item}/price/undo`, { priceId: first.priceId, perBox: 20 }))).toEqual([409, '그 뒤에 가격이 또 바뀌었어요.']);
});

test('손으로 고친 뒤 더 옛 날짜의 invoice가 와도 마지막 가격은 손으로 고친 것', async () => {
  const a = await s.add('새우칩');
  const item = await s.sells(a, '가나상사', 220_000, { date: '2026-12-01' });
  await price(item, { unit: 'box', price: 250_000, perBox: 20 });
  const invoice = (on: string, cost: number) =>
    t.db.query(`insert into price_history (supplier_item_id, unit, unit_price, on_date, source, created_at) values ($1, 'box', $2, $3, 'invoice', $4)`, [item, cost, on, new Date(t.clock.at + DAY)]);
  await invoice('2026-12-28', 230_000);
  expect(await last(a)).toMatchObject({ unitPrice: 250_000 });
  await invoice('2026-12-30', 260_000);
  expect(await last(a)).toMatchObject({ unitPrice: 260_000 });
});

test('박스 가격은 몇 개인지 알아야 하고, 파운드로 파는 것은 파운드로 고친다', async () => {
  const a = await s.add('배추');
  const item = await s.sells(a, '가나상사', 9_000, { unit: 'lb', perBox: null });
  expect(await message(price(item, { unit: 'box', price: 220_000, perBox: null }))).toEqual([400, '1박스에 몇 개인지 먼저 넣어 주세요.']);
  expect((await price(item, { unit: 'box', price: 0, perBox: 2 })).statusCode).toBe(400);
  await price(item, { unit: 'lb', price: 12_000, perBox: null });
  expect(await last(a)).toMatchObject({ unit: 'lb', unitPrice: 12_000, eachPrice: null });
  expect(await message(price(crypto.randomUUID(), { unit: 'lb', price: 12_000, perBox: null }))).toEqual([404, '없는 거래처 상품이에요.']);
});

test('stop-preview: 이 회사에서만 사는 상품 수와 오는 중인 수', async () => {
  const [a, b, c, d] = [await s.add('새우칩'), await s.add('감자칩'), await s.add('배추'), await s.add('안 파는 것')];
  const only = await s.sells(a, '가나상사', 220_000);
  await s.sells(b, '가나상사', 220_000);
  await s.sells(b, '다라유통', 220_000);
  await s.sells(c, '가나상사', 220_000);
  await s.sells(c, '마바식품', 220_000);
  await s.sells(d, '가나상사', 220_000);
  await t.post(`/api/products/${d}/stop`);
  await t.post(`/api/suppliers/${await s.supplier('마바식품')}/stop`);
  await s.ordered([[only, 1]]);
  const preview = async (name: string) => (await t.get(`/api/suppliers/${await s.supplier(name)}/stop-preview`)).json();
  expect(await preview('가나상사')).toEqual({ onlyHere: 2, first: '배추', coming: 1 });
  expect(await preview('다라유통')).toEqual({ onlyHere: 0, first: null, coming: 0 });
});

test('중지하면 비교와 발주에서 빠지고, 다시 거래하면 돌아온다', async () => {
  const a = await s.add('새우칩');
  await s.sells(a, '가나상사', 220_000);
  const id = await s.supplier('가나상사');
  const offers = async () => (await s.dashboard()).low[0]!.offers.length;
  await t.post(`/api/suppliers/${id}/stop`);
  expect([await offers(), (await one(id)).stopped]).toEqual([0, true]);
  await t.post(`/api/suppliers/${id}/resume`);
  expect([await offers(), (await one(id)).stopped]).toEqual([1, false]);
});

test('방금 잘못 추가한 거래처는 지울 수 있고, 기록이 있으면 못 지운다', async () => {
  const { id } = (await add({ name: '가나상사' })).json();
  expect((await t.del(`/api/suppliers/${id}`)).statusCode).toBe(200);
  expect(await list()).toEqual([]);
  await s.sells(await s.add('새우칩'), '다라유통', 220_000);
  expect(await message(t.del(`/api/suppliers/${await s.supplier('다라유통')}`))).toEqual([409, '거래 기록이 있어서 지울 수 없어요. 거래 중지를 쓰세요.']);
});
