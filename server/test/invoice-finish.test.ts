import type { DashboardData } from '@hana/core';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { charge, item, page } from './fake-reader';
import { testApp, type TestApp } from './helpers';
import { CHIPS, DAY, receiving, STICKS } from './receiving';

let t: TestApp;
let r: ReturnType<typeof receiving>;
beforeAll(async () => {
  t = await testApp();
  r = receiving(t);
});
beforeEach(() => t.db.query('truncate product, supplier, invoice, file cascade'));
afterAll(() => t.close());

test('확인할 것이나 애매한 것이 남았으면 입고할 수 없다', async () => {
  const { chips } = await r.two();
  const id = await r.put(page([CHIPS, { ...STICKS, qty: null, unsure: ['qty'] }], { total: '102.00' }));
  const refused = async () => {
    const res = await t.post(`/api/invoices/${id}/finish`);
    return [res.statusCode, res.json().message];
  };
  expect(await refused()).toEqual([409, '아직 확인할 것이 남았어요.']);
  await r.check(id);
  expect(await refused()).toEqual([409, '아직 확인할 것이 남았어요.']);
  expect(await r.stock(chips)).toBe(3);
});

test('3박스(20개입) 적혀 있고 2박스 왔으면 재고 +40, 가격은 바뀌고, 1박스가 덜 온 것으로 남는다', async () => {
  const { chips, sticks } = await r.two();
  const id = await r.put(page([CHIPS, STICKS, charge('DELIVERY', '15.00')]));
  await r.check(id, { NS2140: 2 });
  const done = await r.finish(id);
  expect(done).toEqual({
    stock: [
      { productId: chips, name: '새우칩', add: 40, after: 43 },
      { productId: sticks, name: '초코스틱', add: 40, after: 43 },
    ],
    prices: [{ productId: chips, name: '새우칩', unit: 'each', before: 10_000, after: 11_000 }],
    notAdded: [],
    short: [{ name: '새우칩', qty: 1, unit: 'box' }],
    waiting: [],
    later: 0,
  });
  expect([await r.stock(chips), await r.stock(sticks)]).toEqual([43, 43]);
  expect(await r.last(chips)).toEqual([['box', 220_000, 11_000, '2026-12-22']]);
  expect(await r.view(id)).toMatchObject({ state: 'done', done, canFinish: false, leftToAsk: 0 });
  // The page stays to look at. The big photo is not needed any more.
  expect((await t.db.query('select octet_length(bytes) as n from file')).rows).toHaveLength(1);
  expect((await r.product(chips)).history[0]).toMatchObject({ kind: 'invoice', supplier: '가나상사', qtyText: '2박스', eachPrice: 11_000 });
});

test('같은 코드 두 줄이면 둘 다 더한다', async () => {
  const { chips } = await r.two();
  const id = await r.put(page([CHIPS, { ...CHIPS, qty: '1', amount: '22.00' }]));
  await r.check(id);
  expect((await r.finish(id)).stock).toMatchObject([{ name: '새우칩', add: 80, after: 83 }]);
  expect(await r.stock(chips)).toBe(83);
  expect((await t.db.query(`select 1 from price_history where source = 'invoice'`)).rowCount).toBe(1);
});

test('무상은 재고만 더하고, 품절은 재고도 가격도 그대로고 발주 줄이 out이 된다', async () => {
  const { chips, sticks, sticksItem } = await r.two();
  const [ordered] = await r.s.ordered([[sticksItem, 2]], new Date(t.clock.at - 10 * DAY));
  const id = await r.put(page([{ ...CHIPS, qty: '1', unitPrice: '0.00', amount: '0.00' }, { ...STICKS, qty: null, unitPrice: null, amount: null, out: true }]));
  await r.say(id, (await r.view(id)).asks[0]!.lineId!, { answer: 'free', value: true });
  await r.finish(id);
  expect([await r.stock(chips), await r.stock(sticks)]).toEqual([23, 3]);
  expect([await r.last(chips), await r.last(sticks)]).toEqual([[['box', 200_000, 10_000, '2026-12-01']], [['box', 360_000, 9_000, '2026-12-01']]]);
  expect(await t.one('select state from order_line where id = $1', [ordered])).toEqual({ state: 'out' });
});

test('안 왔으면 재고는 그대로고 가격은 바뀐다. 소모품은 가격만 남는다', async () => {
  const { chips } = await r.two();
  const id = await r.put(page([CHIPS, item('BG10', 'PLASTIC BAG', 2, '30.00', { size: null })]));
  await r.say(id, (await r.view(id)).asks[0]!.lineId!, { supply: true });
  await r.check(id, { NS2140: 0 });
  const done = await r.finish(id);
  expect(done).toMatchObject({ stock: [], short: [{ name: '새우칩', qty: 3, unit: 'box' }], prices: [{ name: '새우칩' }] });
  expect(await r.stock(chips)).toBe(3);
  expect(await r.last(chips)).toEqual([['box', 220_000, 11_000, '2026-12-22']]);
  expect(await t.one(`select unit_price from price_history h join supplier_item i on i.id = h.supplier_item_id where i.supply`)).toEqual({ unit_price: 300_000 });
});

test('더 최근 가격이 있으면 옛날 invoice가 마지막 가격을 덮지 않는다', async () => {
  const { chips, chipsItem } = await r.two();
  await t.db.query('update price_history set on_date = $2 where supplier_item_id = $1', [chipsItem, '2026-12-25']);
  const id = await r.put(page([CHIPS]));
  await r.check(id);
  expect((await r.finish(id)).prices).toEqual([]);
  expect(await r.last(chips)).toEqual([['box', 200_000, 10_000, '2026-12-25']]);
});

test('세면서 이미 넣었다고 하면 그 날짜 뒤에 센 상품만 안 더한다', async () => {
  const { chips, sticks } = await r.two();
  await t.post(`/api/products/${chips}/stock`, { set: 60 });
  const id = await r.put(page([CHIPS, STICKS]));
  await r.check(id);
  expect(await r.view(id)).toMatchObject({ problems: ['counted'], counted: [chips] });
  await r.counted(id, true);
  expect(await r.finish(id)).toMatchObject({ stock: [{ name: '초코스틱', add: 40 }], notAdded: [{ name: '새우칩', count: 60, why: 'counted' }] });
  expect([await r.stock(chips), await r.stock(sticks)]).toEqual([60, 43]);

  // Said the other way round, everything goes in.
  await r.cancel(id);
  await r.counted(id, false);
  await r.finish(id);
  expect([await r.stock(chips), await r.stock(sticks)]).toEqual([120, 43]);
});

test('invoice 없이 먼저 받은 40개는 두 번 더하지 않는다. 60개가 왔으면 20개만 더한다', async () => {
  const { chips, chipsItem } = await r.two();
  const [line] = await r.s.ordered([[chipsItem, 3]], new Date(t.clock.at - 10 * DAY));
  await r.good(await t.post('/api/orders/receive', { lines: [{ lineId: line, qty: 2 }] }));
  expect([await r.stock(chips), await r.s.coming()]).toEqual([43, ['새우칩 1/3']]);
  const id = await r.put(page([CHIPS]));
  await r.check(id);
  expect(await r.finish(id)).toMatchObject({ stock: [{ add: 20, after: 63 }], notAdded: [{ name: '새우칩', count: 40, why: 'received' }] });
  expect([await r.stock(chips), await r.s.coming(), await r.receipts()]).toEqual([63, [], [0]]);

  // The next invoice brings other goods.
  const next = await r.put(page([CHIPS], { number: 'GT-2', date: '2026-12-23' }));
  await r.check(next);
  await r.finish(next);
  expect(await r.stock(chips)).toBe(123);
});

test('스캔해서 새 상품으로 넣은 개수는 같이 셌다고 하면 다시 더하지 않는다', async () => {
  await r.two();
  const tea = await r.s.add('보리차', 48);
  await r.s.sells(tea, '가나상사', null, { code: 'DR5501', perBox: 24 });
  const id = await r.put(page([item('DR5501', 'BARLEY TEA', 3, '17.76', { size: '24/500ML' })]));
  expect((await r.view(id)).problems).toEqual(['counted']);
  await r.counted(id, true);
  await r.check(id);
  expect(await r.finish(id)).toMatchObject({ stock: [{ add: 24, after: 72 }], notAdded: [{ count: 48, why: 'received' }] });
});

test('먼저 받은 지 오래됐거나, invoice보다 한참 전에 받은 것은 다른 물건이다', async () => {
  const { chips, chipsItem } = await r.two();
  const [line] = await r.s.ordered([[chipsItem, 2]], new Date(t.clock.at - 20 * DAY));
  await r.good(await t.post('/api/orders/receive', { lines: [{ lineId: line, qty: 2 }] }));
  await t.db.query('update pre_receipt set created_at = $1', ['2026-12-15T18:00:00Z']);
  const id = await r.put(page([CHIPS]));
  await r.check(id);
  expect((await r.finish(id)).stock).toMatchObject([{ add: 60, after: 103 }]);
  expect(await r.receipts()).toEqual([40]);
  expect(await r.stock(chips)).toBe(103);
});

test('아직 안 센 상품은 재고에 안 들어가고 notAdded에 나온다. 이 invoice에서 만든 상품은 온 만큼이 재고다', async () => {
  const milk = await r.s.add('우유', null);
  await r.s.sells(milk, '가나상사', 100_000, { code: 'MK10', perBox: 10, date: '2026-12-01' });
  const id = await r.put(page([item('MK10', 'MILK', 2, '10.00', { size: '10/1L' }), item('DR5501', 'BARLEY TEA', 2, '17.76', { size: '24/500ML' })]));
  await r.say(id, (await r.view(id)).asks[0]!.lineId!, { create: { name: '보리차', perBox: 24 } });
  await r.check(id);
  const tea = (await r.view(id)).lines[1]!.product!.id;
  expect(await r.finish(id)).toMatchObject({ stock: [{ name: '보리차', add: 48, after: 48 }], notAdded: [{ name: '우유', count: 20, why: 'uncounted' }] });
  expect([await r.stock(milk), await r.stock(tea)]).toEqual([null, 48]);
  await r.cancel(id);
  expect([await r.stock(milk), await r.stock(tea)]).toEqual([null, null]);
});

test('가장 오래된 발주부터 끝나고, 덜 온 만큼은 오는 중에 남는다. invoice 뒤에 보낸 발주는 그대로다', async () => {
  const { chipsItem } = await r.two();
  await r.s.ordered([[chipsItem, 2]], new Date('2026-12-10T18:00:00Z'));
  await r.s.ordered([[chipsItem, 3]], new Date('2026-12-18T18:00:00Z'));
  await r.s.ordered([[chipsItem, 5]], new Date('2026-12-26T18:00:00Z'));
  const id = await r.put(page([CHIPS]));
  await r.check(id);
  await r.finish(id);
  expect(await r.s.coming()).toEqual(expect.arrayContaining(['새우칩 2/3', '새우칩 5/5']));
  expect(await r.s.coming()).toHaveLength(2);
  await r.cancel(id);
  expect((await r.s.coming()).sort()).toEqual(['새우칩 2/2', '새우칩 3/3', '새우칩 5/5']);
});

test('무게로 파는 상품은 넣은 개수만큼 더하고, 기다리던 발주가 끝난다', async () => {
  const beef = await r.s.add('소갈비', 3);
  const beefItem = await r.s.sells(beef, '가나상사', 39_000, { code: 'TF2210', unit: 'lb', perBox: null, date: '2026-12-01' });
  await r.longAgo();
  await r.s.ordered([[beefItem, 2]], new Date(t.clock.at - 10 * DAY));
  const id = await r.put(page([item('TF2210', 'BEEF SHORT RIB', 12.35, '3.99', { size: null, unit: 'lb' })]));
  await r.say(id, (await r.view(id)).asks[0]!.lineId!, { answer: 'lb_count', value: 4 });
  expect(await r.finish(id)).toMatchObject({ stock: [{ add: 4, after: 7 }], prices: [{ unit: 'lb', before: 39_000, after: 39_900 }] });
  expect(await r.s.coming()).toEqual([]);
});

test('안 온다고 한 발주는 닫히고, 온다고 한 발주는 남는다', async () => {
  const { chips, sticksItem } = await r.two();
  const tea = await r.s.add('보리차', 3);
  const teaItem = await r.s.sells(tea, '가나상사', null, { code: 'DR5501' });
  await r.longAgo();
  const [sticksLine, teaLine] = await r.s.ordered([[sticksItem, 1], [teaItem, 1]], new Date(t.clock.at - 10 * DAY));
  const id = await r.put(page([CHIPS]));
  await r.check(id);
  await t.post(`/api/invoices/${id}/missing`, { orderLineIds: [sticksLine], wait: false });
  await t.post(`/api/invoices/${id}/missing`, { orderLineIds: [teaLine], wait: true });
  expect(await r.s.coming()).toHaveLength(2);
  expect(await r.finish(id)).toMatchObject({ waiting: [{ name: '보리차', qty: 1, unit: 'box' }] });
  expect(await r.s.coming()).toEqual(['보리차 1/1']);
  await r.cancel(id);
  expect(await r.s.coming()).toHaveLength(2);
  expect(await r.stock(chips)).toBe(3);
});

test('중간에 하나가 실패하면 재고, 가격, 발주가 하나도 안 바뀐다', async () => {
  const { chips, sticks, chipsItem } = await r.two();
  await r.s.ordered([[chipsItem, 3]], new Date(t.clock.at - 10 * DAY));
  await t.post(`/api/products/${sticks}/stock`, { set: 999_990 });
  await r.longAgo();
  const id = await r.put(page([CHIPS, STICKS]));
  await r.check(id);
  const res = await t.post(`/api/invoices/${id}/finish`);
  expect([res.statusCode, res.json().message]).toEqual([400, '재고는 999,999개까지만 넣을 수 있어요.']);
  expect([await r.stock(chips), await r.last(chips), await r.s.coming()]).toEqual([3, [['box', 200_000, 10_000, '2026-12-01']], ['새우칩 3/3']]);
  expect((await r.view(id)).state).toBe('checking');
});

test('두 번 눌러도 한 번만 들어간다', async () => {
  const { chips } = await r.two();
  const id = await r.put(page([CHIPS]));
  await r.check(id);
  const both = await Promise.all([t.post(`/api/invoices/${id}/finish`), t.post(`/api/invoices/${id}/finish`)]);
  expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  expect(await r.stock(chips)).toBe(63);
});

test('취소하면 재고, 마지막 가격, 발주 줄, 먼저 받은 것이 입고 전과 같다. 확인은 남아서 고쳐서 다시 입고한다', async () => {
  const { chips, chipsItem } = await r.two();
  const [line] = await r.s.ordered([[chipsItem, 3]], new Date(t.clock.at - 10 * DAY));
  await t.post('/api/orders/receive', { lines: [{ lineId: line, qty: 1 }] });
  const before = [await r.stock(chips), await r.last(chips), await r.s.coming(), await r.receipts()];
  const id = await r.put(page([CHIPS]));
  await r.check(id);
  await r.finish(id);
  expect(await r.stock(chips)).toBe(63);
  t.clock.add(DAY);
  expect(await r.cancel(id)).toEqual({ zeroed: [] });
  expect([await r.stock(chips), await r.last(chips), await r.s.coming(), await r.receipts()]).toEqual(before);
  expect(await r.view(id)).toMatchObject({ state: 'checking', done: null, canFinish: true, lines: [{ state: 'ok', got: 3 }] });
  await r.say(id, (await r.view(id)).lines[0]!.id, { got: 2 });
  await r.finish(id);
  expect([await r.stock(chips), await r.s.coming()]).toEqual([43, ['새우칩 1/3']]);
});

test('팔아서 10개만 남았는데 60개를 취소하면 0이 되고 이름을 알려준다. 그 사이에 센 상품은 그대로 둔다', async () => {
  const { chips, sticks } = await r.two();
  const id = await r.put(page([CHIPS, STICKS]));
  await r.check(id);
  await r.finish(id);
  await t.db.query(`with p as (update product set stock = 10 where id = $1 returning id) insert into stock_movement (product_id, before, delta, after, reason, created_at) select id, 63, -53, 10, 'sale', now() from p`, [chips]);
  t.clock.add(1000);
  await t.post(`/api/products/${sticks}/stock`, { set: 41 });
  expect(await r.cancel(id)).toEqual({ zeroed: ['새우칩'] });
  expect([await r.stock(chips), await r.stock(sticks)]).toEqual([0, 41]);
});

test('반품은 재고에서 빼고 가격은 안 바꾼다', async () => {
  const { chips } = await r.two();
  await t.post(`/api/products/${chips}/stock`, { set: 30 });
  await r.longAgo();
  const id = await r.put(page([{ ...CHIPS, qty: '-1', amount: '-22.00' }]));
  await r.say(id, (await r.view(id)).asks[0]!.lineId!, { answer: 'negative', value: true });
  expect(await r.finish(id)).toMatchObject({ stock: [{ add: -20, after: 10 }], prices: [], short: [] });
  await r.cancel(id);
  expect(await r.stock(chips)).toBe(30);
});

test('나중에 정한 줄은 정하는 그때 재고와 가격이 들어간다. 취소하면 같이 빠진다', async () => {
  const { chips, sticks } = await r.two();
  const id = await r.put(page([CHIPS, item('ZZ10', 'MYSTERY', 2, '10.00', { size: null })]));
  const mystery = (await r.view(id)).lines[1]!.id;
  await r.say(id, mystery, { later: true });
  await r.check(id);
  expect(await r.finish(id)).toMatchObject({ later: 1, stock: [{ name: '새우칩' }] });
  const list = async () => (await t.get('/api/invoices')).json()[0];
  expect(await list()).toMatchObject({ state: 'done', left: 1 });
  // Now it can only be decided, so it asks again, with the products it may be.
  expect(await r.view(id)).toMatchObject({ asks: [{ kind: 'unknown', lineId: mystery, like: [] }], lines: [{ state: 'ok' }, { state: 'ask' }] });

  await r.say(id, mystery, { bind: sticks });
  // How many a box holds is not on the paper, and nobody has said it for this code.
  expect(await r.view(id)).toMatchObject({ state: 'done', asks: [{ kind: 'per_box', lineId: mystery }], leftToAsk: 1 });
  expect(await r.stock(sticks)).toBe(3);
  await r.say(id, mystery, { answer: 'per_box', value: 12 });
  expect(await r.stock(sticks)).toBe(27);
  expect(await r.view(id)).toMatchObject({ asks: [], done: { later: 0, stock: [{ name: '새우칩', add: 60 }, { name: '초코스틱', add: 24, after: 27 }] } });
  expect(await r.last(sticks)).toEqual(expect.arrayContaining([['box', 100_000, 8_333, '2026-12-22']]));
  expect(await list()).toMatchObject({ left: 0 });

  // What is in the stock can only be taken back as a whole.
  const res = await t.post(`/api/invoices/${id}/lines/${mystery}`, { got: 1 });
  expect([res.statusCode, res.json().message]).toEqual([409, '이미 입고한 invoice예요.']);
  await r.cancel(id);
  expect([await r.stock(chips), await r.stock(sticks)]).toEqual([3, 3]);
});

test('거래처의 표 모양과 invoice에 찍힌 이름을 기억해서 다음에는 거래처를 묻지 않는다', async () => {
  await r.two();
  const id = await r.put(page([CHIPS], { supplier: 'GANA TRADING INC.' }));
  await r.problem(id, 'supplier', await r.s.supplier('가나상사'));
  await r.check(id);
  await r.finish(id);
  expect(await t.one(`select invoice_layout, invoice_name from supplier where name = '가나상사'`)).toEqual({ invoice_layout: { n: 2, price: 0, amount: 1 }, invoice_name: 'GANA TRADING INC.' });
  expect(await r.view(await r.put(page([CHIPS], { supplier: 'Gana Trading, Inc', number: 'GT-2', date: '2026-12-23' })))).toMatchObject({ supplier: { name: '가나상사' }, problems: [] });
});

test('입고하면 부족에서 사라진다', async () => {
  const { chips } = await r.two();
  const low = async () => ((await t.get('/api/dashboard')).json() as DashboardData).low.map((p) => p.name);
  expect(await low()).toContain('새우칩');
  const id = await r.put(page([CHIPS]));
  await r.check(id);
  await r.finish(id);
  expect(await low()).not.toContain('새우칩');
  expect(await r.stock(chips)).toBe(63);
});

test('입고하지 않은 invoice는 취소할 수 없고, invoice가 있는 거래처는 지울 수 없다', async () => {
  await r.two();
  const id = await r.put(page([CHIPS]));
  const res = await t.post(`/api/invoices/${id}/cancel`);
  expect([res.statusCode, res.json().message]).toEqual([409, '아직 입고하지 않은 invoice예요.']);
  const empty = await r.s.supplier('다라유통');
  await r.problem(id, 'supplier', empty);
  expect((await t.del(`/api/suppliers/${empty}`)).statusCode).toBe(409);
});
