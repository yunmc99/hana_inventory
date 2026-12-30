import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { inTx } from '../src/db';
import { mergeProducts } from '../src/setup/merge';
import { item, page } from './fake-reader';
import { testApp, type TestApp } from './helpers';
import { CHIPS, DAY, receiving, STICKS } from './receiving';

/** What goes wrong only when several things happen to one invoice. */
let t: TestApp;
let r: ReturnType<typeof receiving>;
beforeAll(async () => {
  t = await testApp();
  r = receiving(t);
});
beforeEach(() => t.db.query('truncate product, supplier, invoice, file cascade'));
afterAll(() => t.close());

const mystery = (code: string, qty: number) => item(code, `MYSTERY ${code}`, qty, '10.00', { size: null });
const left = async () => (await t.get('/api/invoices')).json()[0].left;

test('미뤄 둔 줄도 같은 코드의 다른 줄을 정하면 같이 들어가고, 그 뒤에 다른 줄을 정해도 다시 들어가지 않는다', async () => {
  const { chips, sticks } = await r.two();
  const id = await r.put(page([mystery('ZZ10', 2), mystery('ZZ10', 1), mystery('YY20', 1)]));
  const [first, second, third] = (await r.view(id)).lines.map((l) => l.id);
  await r.say(id, first!, { later: true });
  await r.say(id, third!, { later: true });
  await r.say(id, second!, { bind: sticks });
  await r.say(id, second!, { answer: 'per_box', value: 12 });
  await r.check(id);
  expect(await r.finish(id)).toMatchObject({ later: 1, stock: [{ name: '초코스틱', add: 36, after: 39 }] });
  expect(await left()).toBe(1);

  await r.say(id, third!, { bind: chips });
  await r.say(id, third!, { answer: 'per_box', value: 12 });
  expect([await r.stock(sticks), await r.stock(chips)]).toEqual([39, 15]);
  expect(await left()).toBe(0);
});

test('같이 셌는지는 그때 물어본 상품의 그 개수에만 답한 것이다. 그 뒤에 세면 다시 묻는다', async () => {
  const { chips, sticks } = await r.two();
  await r.count(chips, 60);
  const id = await r.put(page([CHIPS, STICKS]));
  await r.check(id);
  expect((await r.view(id)).counted).toEqual([chips]);
  await r.counted(id, false);
  expect((await r.view(id)).problems).toEqual([]);

  t.clock.add(1000);
  await r.count(sticks, 43);
  expect(await r.view(id)).toMatchObject({ problems: ['counted'], counted: [sticks], canFinish: false });
  await r.counted(id, true);
  t.clock.add(1000);
  await r.count(chips, 118);
  expect(await r.view(id)).toMatchObject({ problems: ['counted'], counted: [chips] });
  await r.counted(id, true);
  expect(await r.finish(id)).toMatchObject({ stock: [], notAdded: [{ name: '새우칩', count: 60, why: 'counted' }, { name: '초코스틱', count: 40, why: 'counted' }] });
  expect([await r.stock(chips), await r.stock(sticks)]).toEqual([118, 43]);
});

test('다른 휴대폰이 그 사이에 센 상품에는 답이 가지 않는다', async () => {
  const { chips, sticks } = await r.two();
  await r.count(chips, 60);
  const id = await r.put(page([CHIPS, STICKS]));
  await r.count(sticks, 43);
  await r.good(await t.post(`/api/invoices/${id}/problem`, { kind: 'counted', value: false, products: [chips] }));
  expect(await r.view(id)).toMatchObject({ problems: ['counted'], counted: [sticks] });
});

test('입고한 뒤에 센 상품으로 미뤄 둔 줄을 정하면, 전에 한 답을 쓰지 않고 다시 묻는다', async () => {
  const { chips, sticks } = await r.two();
  await r.count(chips, 3);
  const id = await r.put(page([CHIPS, mystery('ZZ10', 2)]));
  const line = (await r.view(id)).lines[1]!.id;
  await r.say(id, line, { later: true });
  await r.check(id);
  await r.counted(id, false);
  await r.finish(id);

  t.clock.add(3 * DAY);
  await r.count(sticks, 27);
  await r.say(id, line, { bind: sticks });
  await r.say(id, line, { answer: 'per_box', value: 12 });
  expect(await r.view(id)).toMatchObject({ problems: ['counted'], counted: [sticks], leftToAsk: 1 });
  expect(await r.stock(sticks)).toBe(27);
  await r.counted(id, true);
  expect(await r.stock(sticks)).toBe(27);
  expect(await r.view(id)).toMatchObject({ problems: [], leftToAsk: 0, done: { later: 0 } });
});

test('취소하면 그때 재고를 더한 상품에서 뺀다. 그 뒤에 코드가 다른 상품으로 옮겨졌어도', async () => {
  const { chips, sticks } = await r.two();
  const id = await r.put(page([CHIPS]));
  await r.check(id);
  await r.finish(id);
  expect([await r.stock(chips), await r.stock(sticks)]).toEqual([63, 3]);
  const next = await r.put(page([CHIPS], { number: 'GT-2', date: '2026-12-23' }));
  await r.say(next, (await r.view(next)).lines[0]!.id, { bind: sticks });
  await r.cancel(id);
  expect([await r.stock(chips), await r.stock(sticks)]).toEqual([3, 3]);
});

test('취소할 때 팔지 않는 소모품이 됐거나 다른 상품과 묶였어도 더한 만큼 뺀다', async () => {
  const { chips, sticks } = await r.two();
  const id = await r.put(page([CHIPS, STICKS]));
  await r.check(id);
  await r.finish(id);
  const next = await r.put(page([CHIPS], { number: 'GT-2', date: '2026-12-23' }));
  await r.say(next, (await r.view(next)).lines[0]!.id, { supply: true });
  const other = await r.s.add('초코막대', 10);
  await inTx(t.db, (tx) => mergeProducts(tx, other, [sticks], new Date(t.clock.at)));
  expect([await r.stock(chips), await r.stock(other)]).toEqual([63, 53]);
  await r.cancel(id);
  expect([await r.stock(chips), await r.stock(other)]).toEqual([3, 13]);
});

test('가격이나 금액에 마이너스가 있으면 돌려보낸 것이다. 재고에서 빼고, 가격은 남기지 않는다', async () => {
  const { chips, sticks } = await r.two();
  await r.count(chips, 30);
  await r.count(sticks, 90);
  await r.longAgo();
  // Printed as 1 × -22.00 = -22.00, and as 1 × 36.00 = -36.00.
  const id = await r.put(page([{ ...CHIPS, qty: '1', unitPrice: '-22.00', amount: '-22.00' }, { ...STICKS, qty: '1', unitPrice: '36.00', amount: '-36.00' }]));
  const [first, second] = (await r.view(id)).lines.map((l) => l.id);
  await r.say(id, first!, { answer: 'negative', value: true });
  await r.say(id, second!, { answer: 'math', value: true });
  await r.say(id, second!, { answer: 'negative', value: true });
  expect((await r.view(id)).lines).toMatchObject([{ qty: -1, unitPrice: 220_000, amount: -220_000, got: -1, state: 'ok' }, { qty: -1, unitPrice: 360_000, got: -1, state: 'ok' }]);
  expect(await r.finish(id)).toMatchObject({ stock: [{ add: -20, after: 10 }, { add: -40, after: 50 }], prices: [], short: [] });
  expect([await r.last(chips), await r.last(sticks)]).toEqual([[['box', 200_000, 10_000, '2026-12-01']], [['box', 360_000, 9_000, '2026-12-01']]]);
});

test('재고는 그대로라고 한 반품은 재고도 가격도 안 바꾸고, 덜 온 것으로도 안 나온다', async () => {
  const { chips } = await r.two();
  const id = await r.put(page([{ ...CHIPS, qty: '1', unitPrice: '-22.00', amount: '-22.00' }]));
  await r.say(id, (await r.view(id)).lines[0]!.id, { answer: 'negative', value: false });
  expect(await r.finish(id)).toMatchObject({ stock: [], prices: [], short: [], notAdded: [] });
  expect([await r.stock(chips), await r.last(chips)]).toEqual([3, [['box', 200_000, 10_000, '2026-12-01']]]);
});

test('돌려보낸 줄은 몇 개인지 고쳐도, 무게로 파는 것이어도 재고에서 뺀다', async () => {
  const { chips } = await r.two();
  const beef = await r.s.add('소갈비', 9);
  await r.s.sells(beef, '가나상사', 39_000, { code: 'TF2210', unit: 'lb', perBox: null, date: '2026-12-01' });
  await r.count(chips, 50);
  await r.longAgo();
  const id = await r.put(page([{ ...CHIPS, qty: '-1', amount: '-22.00' }, item('TF2210', 'BEEF SHORT RIB', -12.35, '3.99', { size: null, unit: 'lb' })]));
  const [back, ribs] = (await r.view(id)).lines.map((l) => l.id);
  await r.say(id, back!, { answer: 'negative', value: true });
  await r.say(id, back!, { got: 2 });
  await r.say(id, ribs!, { answer: 'negative', value: true });
  await r.say(id, ribs!, { answer: 'lb_count', value: 4 });
  await r.finish(id);
  expect([await r.stock(chips), await r.stock(beef)]).toEqual([10, 5]);
});

test('마이너스 가격은 받지 않는다', async () => {
  await r.two();
  const id = await r.put(page([CHIPS]));
  const line = (await r.view(id)).lines[0]!.id;
  expect((await t.post(`/api/invoices/${id}/lines/${line}`, { fix: { unitPrice: -220_000 } })).statusCode).toBe(400);
  expect((await t.post(`/api/invoices/${id}/lines`, { name: 'CREDIT', qty: 1, unit: 'box', unitPrice: -220_000 })).statusCode).toBe(400);
});

test('등록하면서 센 개수에 이 물건이 들어 있는지 묻는다. 새로 온 것이면 모두 더한다', async () => {
  await r.two();
  const tea = await r.s.add('보리차', 10);
  await r.s.sells(tea, '가나상사', null, { code: 'DR5501', perBox: 24 });
  t.clock.add(2 * DAY);
  const today = new Date(t.clock.at).toISOString().slice(0, 10);
  const id = await r.put(page([item('DR5501', 'BARLEY TEA', 1, '17.76', { size: '24/500ML' })], { date: today }));
  await r.check(id);
  expect(await r.view(id)).toMatchObject({ problems: ['counted'], counted: [tea] });
  await r.counted(id, false);
  expect(await r.finish(id)).toMatchObject({ stock: [{ add: 24, after: 34 }], notAdded: [] });
  // Said the other way round, only what was not there yet goes in.
  await r.cancel(id);
  await r.counted(id, true);
  expect(await r.finish(id)).toMatchObject({ stock: [{ add: 14, after: 24 }], notAdded: [{ count: 10, why: 'received' }] });
  expect(await r.receipts()).toEqual([0]);
});

test('새 상품으로 만들었다가 이미 있는 상품으로 바꾸면, 온 만큼을 재고로 치지 않는다', async () => {
  await r.two();
  const milk = await r.s.add('우유', null);
  const id = await r.put(page([item('MK10', 'MILK', 2, '10.00', { size: '12/1L' })]));
  const line = (await r.view(id)).lines[0]!.id;
  await r.say(id, line, { create: { name: '우유 새것', perBox: 12 } });
  await r.say(id, line, { bind: milk });
  await r.check(id);
  expect(await r.finish(id)).toMatchObject({ stock: [], notAdded: [{ name: '우유', count: 24, why: 'uncounted' }] });
  expect(await r.stock(milk)).toBe(null);
});

test('무상인데 원래 가격이 적혀 있으면 마지막 가격은 그대로다', async () => {
  const { chips } = await r.two();
  const id = await r.put(page([{ ...CHIPS, qty: '1', unitPrice: '25.00', amount: '0.00' }]));
  const line = (await r.view(id)).lines[0]!.id;
  await r.say(id, line, { answer: 'math', value: true });
  await r.say(id, line, { answer: 'free', value: true });
  expect(await r.finish(id)).toMatchObject({ stock: [{ add: 20 }], prices: [] });
  expect(await r.last(chips)).toEqual([['box', 200_000, 10_000, '2026-12-01']]);
});

test('거래처를 잘못 골라 입고했다가 취소하면, 종이의 회사 이름을 그 거래처로 기억하지 않는다', async () => {
  await r.two();
  const wrong = await r.s.supplier('다라유통');
  const id = await r.put(page([mystery('ZZ10', 1)], { supplier: 'GANA TRADING INC.' }));
  await r.problem(id, 'supplier', wrong);
  await r.say(id, (await r.view(id)).lines[0]!.id, { create: { name: '알 수 없는 것', perBox: 1 } });
  await r.check(id);
  await r.finish(id);
  await r.cancel(id);
  expect(await t.one('select invoice_name, invoice_layout from supplier where id = $1', [wrong])).toEqual({ invoice_name: null, invoice_layout: null });
  expect(await r.view(await r.put(page([CHIPS], { supplier: 'GANA TRADING INC.', number: 'GT-2', date: '2026-12-23' })))).toMatchObject({ supplier: null, problems: ['supplier'] });
});

test('종이에 적힌 이름의 거래처가 둘이면 고르지 않고 묻는다. 고르면 그 뒤로는 그 거래처다', async () => {
  await r.two();
  const other = await r.s.supplier('다라유통');
  await t.db.query(`update supplier set invoice_name = '가나 상사' where id = $1`, [other]);
  const id = await r.put(page([CHIPS]));
  expect(await r.view(id)).toMatchObject({ supplier: null, supplierName: '가나상사', problems: ['supplier'] });
  await r.problem(id, 'supplier', await r.s.supplier('가나상사'));
  await r.check(id);
  await r.finish(id);
  expect(await r.view(await r.put(page([CHIPS], { number: 'GT-2', date: '2026-12-23' })))).toMatchObject({ supplier: { name: '가나상사' }, problems: [] });
});
