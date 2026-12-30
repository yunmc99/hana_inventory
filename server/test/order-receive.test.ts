import type { HistoryRow, ProductDetail } from '@hana/core';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { inTx } from '../src/db';
import { settleOrders } from '../src/orders/receive';
import { mergeProducts, undoMerge } from '../src/setup/merge';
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

const act = async (line: string, what: string, body: object = {}) => {
  const res =
    what === 'receive' ? await t.post('/api/orders/receive', { lines: [{ lineId: line, ...body }] })
    : what === 'reopen' ? await t.post('/api/orders/reopen', { lineIds: [line] })
    : await t.post(`/api/orders/lines/${line}/${what}`, {});
  return [res.statusCode, res.json()?.message ?? null] as const;
};
const ok = async (line: string, what: string, body: object = {}) => expect(await act(line, what, body)).toEqual([200, null]);
const receive = (line: string, qty: number, more: object = {}) => ok(line, 'receive', { qty, ...more });
const line = (id: string) => t.one<{ state: string; received: number }>('select state, received from order_line where id = $1', [id]);
const product = async (id: string): Promise<ProductDetail> => (await t.get(`/api/products/${id}`)).json();
const stock = async (id: string) => (await product(id)).stock;
const receipts = async (source = 'order') =>
  (await t.db.query('select product_id, count, remaining, added from pre_receipt where source = $1 order by created_at, count', [source])).rows;

test('2박스(20개입)를 받으면 재고 +40, 줄은 done, 가격 기록은 그대로, pre_receipt에 40', async () => {
  const a = await s.add('새우칩', 3);
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000, { perBox: 20 }), 2]]);
  await receive(l!, 2);
  expect(await stock(a)).toBe(43);
  expect(await line(l!)).toEqual({ state: 'done', received: 2 });
  expect(await receipts()).toEqual([{ product_id: a, count: 40, remaining: 40, added: 40 }]);
  expect(await s.coming()).toEqual([]);
  expect((await product(a)).items[0]!.last!.unitPrice).toBe(220_000);
  expect((await t.db.query('select 1 from price_history')).rowCount).toBe(1);
});

test('2박스 중 1박스만 받으면 received 1, open으로 남고 coming의 left가 1', async () => {
  const a = await s.add('새우칩', 3);
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000), 2]]);
  await receive(l!, 1);
  expect(await line(l!)).toEqual({ state: 'open', received: 1 });
  expect(await s.coming()).toEqual(['새우칩 1/2']);
  await receive(l!, 1);
  expect(await line(l!)).toEqual({ state: 'done', received: 2 });
  expect(await stock(a)).toBe(43);
});

test('시킨 것보다 많이 와도 온 만큼 들어간다. 낱개로 시키면 낱개로 들어간다', async () => {
  const a = await s.add('새우칩', 0);
  const item = await s.sells(a, '가나상사', 220_000, { perBox: null });
  const [more, each] = await s.ordered([[await s.sells(a, '다라유통', 220_000, { perBox: 10 }), 2], [item, 7, 'each']]);
  await receive(more!, 3);
  await receive(each!, 7);
  expect(await stock(a)).toBe(37);
  expect(await line(more!)).toEqual({ state: 'done', received: 3 });
});

test('보낸 뒤에 재고를 셌으면 그때 같이 셌는지 묻는다. 같이 셌으면 다시 더하지 않는다', async () => {
  const a = await s.add('새우칩', 1);
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000, { perBox: 20 }), 2]]);
  const seen = async () => [(await s.dashboard()).coming[0]!.lines[0]!.countedAt, (await product(a)).history.find((h) => h.order)!.order!.countedAt];
  expect(await seen()).toEqual([null, null]);
  t.clock.add(DAY);
  await t.post(`/api/products/${a}/stock`, { set: 41 });
  const at = new Date(t.clock.at).toISOString();
  expect(await seen()).toEqual([at, at]);
  t.clock.add(DAY);
  expect(await act(l!, 'receive', { qty: 2 })).toEqual([409, '재고를 고칠 때 이 물건도 넣었는지 골라 주세요.']);
  await receive(l!, 2, { counted: true });
  expect([await stock(a), await line(l!)]).toEqual([41, { state: 'done', received: 2 }]);
  expect(await receipts()).toEqual([{ product_id: a, count: 40, remaining: 40, added: 0 }]);
  await ok(l!, 'reopen');
  expect(await stock(a)).toBe(41);
  await receive(l!, 2, { counted: false });
  expect(await stock(a)).toBe(81);
});

test('보낸 뒤에 재고를 손으로 더했어도 묻는다. 뺀 것은 묻지 않는다', async () => {
  const a = await s.add('새우칩', 1);
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000, { perBox: 20 }), 2]]);
  t.clock.add(1000);
  await t.post(`/api/products/${a}/stock`, { add: -1 });
  await receive(l!, 1);
  t.clock.add(1000);
  await t.post(`/api/products/${a}/stock`, { add: 20 });
  expect((await act(l!, 'receive', { qty: 1 }))[0]).toBe(409);
  await receive(l!, 1, { counted: true });
  expect(await stock(a)).toBe(40);
});

test('받거나 되돌리면 바뀐 재고를 알려 준다. 안 센 상품은 미확인 그대로다', async () => {
  const [a, b] = [await s.add('새우칩', 3), await s.add('감자칩', null)];
  const lines = await s.ordered([[await s.sells(a, '가나상사', 220_000), 1], [await s.sells(b, '가나상사', 220_000), 1]]);
  const res = await t.post('/api/orders/receive', { lines: lines.map((lineId) => ({ lineId, qty: 1 })) });
  const sorted = (x: { lineId: string }[]) => x.sort((p, q) => lines.indexOf(p.lineId) - lines.indexOf(q.lineId));
  expect(sorted(res.json())).toEqual([{ lineId: lines[0], stock: 23 }, { lineId: lines[1], stock: null }]);
  expect(sorted((await t.post('/api/orders/reopen', { lineIds: lines })).json())).toEqual([{ lineId: lines[0], stock: 3 }, { lineId: lines[1], stock: null }]);
});

test('1박스에 든 개수가 틀렸으면 받으면서 고친다. 개당 가격도 따라간다', async () => {
  const a = await s.add('새우칩', 3);
  const item = await s.sells(a, '가나상사', 240_000, { perBox: 20 });
  const [l] = await s.ordered([[item, 2]]);
  await receive(l!, 1, { perBox: 24 });
  expect(await stock(a)).toBe(27);
  expect(await t.one('select per_box, per_box_ok from supplier_item')).toEqual({ per_box: 24, per_box_ok: true });
  expect((await product(a)).items[0]!.last!.eachPrice).toBe(10_000);
  await receive(l!, 1);
  expect(await stock(a)).toBe(51);
});

test('보낸 뒤에 다른 데서 고친 박스당 개수가 오는 중인 발주에도 맞는다', async () => {
  const a = await s.add('새우칩', 3);
  const item = await s.sells(a, '가나상사', 240_000, { perBox: 20 });
  const [l] = await s.ordered([[item, 1]]);
  await t.put(`/api/supplier-items/${item}/price`, { unit: 'box', price: 240_000, perBox: 24 });
  expect((await s.dashboard()).coming[0]!.lines[0]!.perBox).toBe(24);
  expect((await product(a)).history.find((h) => h.order)!.order!.perBox).toBe(24);
  await receive(l!, 1);
  expect(await stock(a)).toBe(27);
});

test('박스당 개수를 모르면 400 "1박스에 몇 개인지 먼저 넣어 주세요."이고, 같이 넣으면 거래처 상품에 남는다', async () => {
  const a = await s.add('새우칩', 1);
  const item = await s.sells(a, '가나상사', 220_000, { perBox: null });
  const [l] = await s.ordered([[item, 2]]);
  expect(await act(l!, 'receive', { qty: 2 })).toEqual([400, '1박스에 몇 개인지 먼저 넣어 주세요.']);
  expect(await line(l!)).toEqual({ state: 'open', received: 0 });
  await receive(l!, 2, { perBox: 12 });
  expect(await stock(a)).toBe(25);
  expect((await product(a)).items[0]!.perBox).toBe(12);
});

test('거래처가 박스당 개수를 안 적었으면 상품에 적힌 것을 쓴다', async () => {
  const a = await s.add('새우칩', 1, { perBox: 30 });
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000, { perBox: null }), 1]]);
  await receive(l!, 1);
  expect(await stock(a)).toBe(31);
});

test('재고 미확인 상품을 받으면 줄은 done이고 재고는 미확인 그대로', async () => {
  const a = await s.add('새우칩', null);
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000), 1]]);
  await receive(l!, 1);
  expect(await stock(a)).toBeNull();
  expect(await line(l!)).toMatchObject({ state: 'done' });
  expect(await receipts()).toEqual([{ product_id: a, count: 20, remaining: 20, added: 0 }]);
  await ok(l!, 'reopen');
  expect(await stock(a)).toBeNull();
});

test('두 휴대폰이 같은 줄을 같이 받아도 한 번만 들어간다', async () => {
  const a = await s.add('새우칩', 0);
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000), 1]]);
  const all = await Promise.all([1, 2, 3].map(() => act(l!, 'receive', { qty: 1 })));
  expect(all.map(([status]) => status).sort()).toEqual([200, 409, 409]);
  expect(all.find(([status]) => status === 409)![1]).toBe('이미 끝난 발주예요.');
  expect(await stock(a)).toBe(20);
});

test('안 되는 수량은 거절한다', async () => {
  const a = await s.add('새우칩', 0);
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000), 1]]);
  const [uncounted] = await s.ordered([[await s.sells(await s.add('감자칩', null), '가나상사', 220_000), 1]]);
  for (const qty of [0, -1, 1.5]) expect((await act(l!, 'receive', { qty }))[0]).toBe(400);
  for (const id of [l!, uncounted!]) expect(await act(id, 'receive', { qty: 999_999 })).toEqual([400, '재고는 999,999개까지만 넣을 수 있어요.']);
  expect((await act(crypto.randomUUID(), 'receive', { qty: 1 }))[0]).toBe(404);
});

test('out이면 low에 "지난 발주 품절"로 돌아온다', async () => {
  const a = await s.add('새우칩', 2);
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000), 2]]);
  expect(await s.low()).toEqual([]);
  await ok(l!, 'out');
  expect((await s.dashboard()).low).toMatchObject([{ name: '새우칩', lastOut: true }]);
  expect(await s.coming()).toEqual([]);
});

test('하나도 안 온 줄을 close하면 발주 취소이고, 5개 이하면 low로 돌아온다', async () => {
  const a = await s.add('새우칩', 2);
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000), 2]]);
  await ok(l!, 'close');
  expect((await s.dashboard()).low).toMatchObject([{ name: '새우칩', lastOut: false }]);
  expect(await act(l!, 'close')).toEqual([409, '이미 끝난 발주예요.']);
});

test('out, close, 받음은 reopen으로 되돌린다. 받음을 되돌리면 넣은 재고와 pre_receipt도 빠진다', async () => {
  const a = await s.add('새우칩', 3);
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000), 2]]);
  for (const what of ['out', 'close']) {
    await ok(l!, what);
    await ok(l!, 'reopen');
    expect(await s.coming()).toEqual(['새우칩 2/2']);
  }
  await receive(l!, 1);
  await receive(l!, 1);
  await ok(l!, 'reopen');
  expect([await stock(a), await s.coming(), (await receipts()).length]).toEqual([23, ['새우칩 1/2'], 1]);
  await ok(l!, 'reopen');
  expect([await stock(a), await s.coming(), (await receipts()).length]).toEqual([3, ['새우칩 2/2'], 0]);
  expect(await act(l!, 'reopen')).toEqual([409, '되돌릴 것이 없어요.']);
});

test('받은 뒤에 다시 셌으면 받음을 되돌려도 센 개수는 그대로', async () => {
  const a = await s.add('새우칩', 3);
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000), 2]]);
  await receive(l!, 2);
  t.clock.add(60_000);
  await t.post(`/api/products/${a}/stock`, { set: 5 });
  await ok(l!, 'reopen');
  expect([await stock(a), await s.coming()]).toEqual([5, ['새우칩 2/2']]);
});

test('invoice가 이미 쓴 pre_receipt가 있으면 reopen은 409 "이미 invoice로 입고했어요."', async () => {
  const a = await s.add('새우칩', 3);
  const [l, byInvoice] = await s.ordered([[await s.sells(a, '가나상사', 220_000), 2], [await s.sells(a, '다라유통', 220_000), 1]]);
  await receive(l!, 2);
  await t.db.query('update pre_receipt set remaining = 10 where line_id is not null');
  expect(await act(l!, 'reopen')).toEqual([409, '이미 invoice로 입고했어요.']);
  expect(await stock(a)).toBe(43);
  await t.db.query(`update order_line set state = 'done', received = 1 where id = $1`, [byInvoice]);
  expect(await act(byInvoice!, 'reopen')).toEqual([409, '이미 invoice로 입고했어요.']);
});

test('아직 안 보낸 발주는 받을 수 없다', async () => {
  const a = await s.add('새우칩', 3);
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000), 2]]);
  await t.db.query(`update purchase_order set state = 'failed', sent_at = null`);
  for (const what of ['receive', 'out', 'close', 'reopen']) expect(await act(l!, what, { qty: 1 })).toEqual([409, '아직 안 보낸 발주예요.']);
});

const settle = (company: string, productId: string, boxes: number, each = 0) =>
  inTx(t.db, async (tx) => settleOrders(tx, { supplierId: await s.supplier(company), productId, boxes, each }));

test('settleOrders: 같은 상품을 두 번 시켰으면 오래된 것부터, 더 많이 오면 넘치는 만큼은 무시', async () => {
  const a = await s.add('새우칩', 3);
  const item = await s.sells(a, '가나상사', 220_000);
  const other = await s.sells(a, '다라유통', 220_000);
  const at = t.clock.at;
  const [late] = await s.ordered([[item, 3]], new Date(at));
  const [early] = await s.ordered([[item, 2]], new Date(at - 3 * DAY));
  const [elsewhere] = await s.ordered([[other, 1]], new Date(at - 5 * DAY));
  expect(await settle('가나상사', a, 3)).toEqual([{ lineId: early, received: 2 }, { lineId: late, received: 1 }]);
  expect([await line(early!), await line(late!), await line(elsewhere!)]).toEqual([
    { state: 'done', received: 2 },
    { state: 'open', received: 1 },
    { state: 'open', received: 0 },
  ]);
  expect(await settle('가나상사', a, 9)).toEqual([{ lineId: late, received: 2 }]);
  expect(await settle('가나상사', a, 1)).toEqual([]);
  expect(await stock(a)).toBe(3);
});

test('settleOrders: 단위가 달라도 박스당 개수로 맞추고, 모르면 같은 단위만 맞춘다', async () => {
  const a = await s.add('새우칩', 3);
  const known = await s.sells(a, '가나상사', 220_000, { perBox: 20 });
  const [boxes, pieces] = await s.ordered([[known, 1], [known, 30, 'each']]);
  // 25 pieces are one full box and 5 more.
  expect(await settle('가나상사', a, 0, 25)).toEqual([{ lineId: boxes, received: 1 }, { lineId: pieces, received: 5 }]);
  expect(await settle('가나상사', a, 2)).toEqual([{ lineId: pieces, received: 25 }]);

  const b = await s.add('배추', 3);
  const [unknown] = await s.ordered([[await s.sells(b, '가나상사', 220_000, { perBox: null }), 2]]);
  expect(await settle('가나상사', b, 0, 40)).toEqual([]);
  expect(await settle('가나상사', b, 2)).toEqual([{ lineId: unknown, received: 2 }]);
});

test('count 5로 새 상품을 등록하면 pre_receipt에 5. 0개나 미확인이면 없다', async () => {
  const a = await s.add('새우칩', 5);
  await s.add('감자칩', 0);
  await s.add('배추', null);
  expect(await receipts('register')).toEqual([{ product_id: a, count: 5, remaining: 5, added: 5 }]);
  expect((await t.post('/api/products/erase', { ids: [a], stopRest: false })).statusCode).toBe(200);
  expect(await receipts('register')).toEqual([]);
});

test('묶으면 먼저 받은 개수도 따라가고, 묶기를 되돌리면 돌아온다', async () => {
  const [a, b] = [await s.add('새우칩', 5), await s.add('새우칩 옛 바코드', 7)];
  const { mergeId } = await inTx(t.db, (tx) => mergeProducts(tx, a, [b], new Date(t.clock.at)));
  expect((await receipts('register')).map((r) => r.product_id)).toEqual([a, a]);
  await inTx(t.db, (tx) => undoMerge(tx, mergeId, new Date(t.clock.at)));
  expect((await receipts('register')).map((r) => [r.product_id, r.count])).toEqual([[a, 5], [b, 7]]);
});

test('둘 다 담아 둔 상품을 묶거나 옮기면 나중에 담은 한 줄만 남는다', async () => {
  const [a, b, c] = [await s.add('새우칩'), await s.add('감자칩'), await s.add('배추')];
  const items = [await s.sells(a, '가나상사', 1), await s.sells(b, '다라유통', 1), await s.sells(c, '마바식품', 1)];
  for (const [i, id] of [b, a, c].entries()) {
    t.clock.add(1000);
    await t.put(`/api/cart/${id}`, { supplierItemId: items[[a, b, c].indexOf(id)], qty: i + 1, unit: 'box' });
  }
  const cart = async () => (await t.get('/api/cart')).json().suppliers.map((x: { supplier: string }) => x.supplier);
  await inTx(t.db, (tx) => mergeProducts(tx, b, [a], new Date(t.clock.at)));
  expect(await cart()).toEqual(['가나상사', '마바식품']);
  await t.post(`/api/supplier-items/${items[2]}/move`, { productId: b });
  expect(await cart()).toEqual(['마바식품']);
});

test('상품의 산 기록에 발주가 새것부터 나온다. 안 온 것은 받을 줄 번호가 있다', async () => {
  const a = await s.add('새우칩', 3);
  const item = await s.sells(a, '가나상사', 220_000, { date: '2026-12-20' });
  // Late in the evening in the shop, already the next day in UTC.
  const [open] = await s.ordered([[item, 2]], new Date('2026-12-29T04:00:00Z'));
  const [out] = await s.ordered([[item, 5, 'each']], new Date('2026-12-10T20:00:00Z'));
  await ok(out!, 'out');
  await receive(open!, 1, { counted: false });
  const { history, countedAt: counted } = await product(a);
  expect(history).toEqual<HistoryRow[]>([
    { date: '2026-12-28', supplier: '가나상사', qtyText: '2박스', eachPrice: null, kind: 'order', order: { lineId: open!, state: 'open', left: 1, unit: 'box', perBox: 20, countedAt: counted }, refId: null },
    { date: '2026-12-20', supplier: '가나상사', qtyText: '', eachPrice: 11_000, kind: 'import', order: null, refId: null },
    { date: '2026-12-10', supplier: '가나상사', qtyText: '5개', eachPrice: null, kind: 'order', order: { lineId: out!, state: 'out', left: 5, unit: 'each', perBox: 20, countedAt: counted }, refId: null },
  ]);
  await t.db.query(`update purchase_order set state = 'failed', sent_at = null`);
  expect((await product(a)).history).toHaveLength(1);
});

test('여러 줄을 한꺼번에 받고 한꺼번에 되돌린다. 하나라도 안 되면 아무것도 안 바뀐다', async () => {
  const [a, b] = [await s.add('새우칩', 3), await s.add('감자칩', 0)];
  const lines = await s.ordered([[await s.sells(a, '가나상사', 220_000, { perBox: 20 }), 2], [await s.sells(b, '가나상사', 180_000, { perBox: 10 }), 1]]);
  const stocks = async () => [await stock(a), await stock(b)];
  const post = (qty: number[]) => t.post('/api/orders/receive', { lines: lines.map((lineId, i) => ({ lineId, qty: qty[i] })) });
  expect((await post([1, 1])).statusCode).toBe(200);
  expect(await stocks()).toEqual([23, 10]);
  // The second one is done already.
  expect((await post([1, 1])).statusCode).toBe(409);
  expect(await stocks()).toEqual([23, 10]);
  expect((await t.post('/api/orders/reopen', { lineIds: lines })).statusCode).toBe(200);
  expect(await stocks()).toEqual([3, 0]);
  expect((await s.coming()).sort()).toEqual(['감자칩 1/1', '새우칩 2/2']);
  expect((await t.post('/api/orders/receive', { lines: [] })).statusCode).toBe(400);
  expect((await t.post('/api/orders/receive', { lines: [{ lineId: lines[0], qty: 1 }, { lineId: lines[0], qty: 1 }] })).statusCode).toBe(400);
});

test('1박스에 몇 개인지 오는 중 목록과 산 기록에 나온다', async () => {
  const a = await s.add('새우칩', 3, { perBox: null });
  const [l] = await s.ordered([[await s.sells(a, '가나상사', 220_000, { perBox: null }), 2]]);
  const seen = async () => [(await s.dashboard()).coming[0]!.lines[0]!.perBox, (await product(a)).history[0]!.order!.perBox];
  expect(await seen()).toEqual([null, null]);
  await receive(l!, 1, { perBox: 12 });
  expect(await seen()).toEqual([12, 12]);
});
