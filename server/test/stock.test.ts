import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { inTx } from '../src/db';
import { changeStock } from '../src/stock/change';
import { testApp, type TestApp } from './helpers';

let t: TestApp;
beforeAll(async () => void (t = await testApp()));
afterAll(() => t.close());

const at = () => new Date(t.clock.at);

async function product(stock: number | null = null): Promise<string> {
  const { id } = await t.one<{ id: string }>(`insert into product (name) values ('새우깡') returning id`);
  if (stock !== null) await inTx(t.db, (tx) => changeStock(tx, { productId: id, reason: 'first_count', set: stock, at: at() }));
  return id;
}
const read = (id: string) => t.one<{ stock: number | null; counted_at: Date | null }>('select stock, counted_at from product where id = $1', [id]);
const moves = async (id: string) =>
  (await t.db.query('select before, delta, after, reason from stock_movement where product_id = $1 order by id', [id])).rows;
const stock = (id: string, body: object, requestId?: string) => t.post(`/api/products/${id}/stock`, body, requestId);

test('안 센 상품에 add하면 그대로 재고 미확인이고 기록도 없다', async () => {
  const id = await product();
  const res = await stock(id, { add: 5 });
  expect(res.json()).toEqual({ before: null, after: null, delta: 0, clipped: false, movementId: null });
  expect(await read(id)).toEqual({ stock: null, counted_at: null });
  expect(await moves(id)).toEqual([]);
});

test('안 센 상품을 12로 맞추면 첫 재고 확인으로 남는다', async () => {
  const id = await product();
  const res = await stock(id, { set: 12 });
  expect(res.json()).toEqual({ before: null, after: 12, delta: 12, clipped: false, movementId: expect.any(Number) });
  expect(await read(id)).toEqual({ stock: 12, counted_at: at() });
  expect(await moves(id)).toEqual([{ before: null, delta: 12, after: 12, reason: 'first_count' }]);
});

test('안 센 상품을 0으로 맞춰도 센 것이다', async () => {
  const id = await product();
  await stock(id, { set: 0 });
  expect((await read(id)).stock).toBe(0);
  expect(await moves(id)).toEqual([{ before: null, delta: 0, after: 0, reason: 'first_count' }]);
});

test('센 상품을 고치면 이유는 adjust이고, 맞추기만 센 날짜를 바꾼다', async () => {
  const id = await product(3);
  const first = (await read(id)).counted_at;
  t.clock.add(86_400_000);
  await stock(id, { add: 2 });
  expect(await read(id)).toEqual({ stock: 5, counted_at: first });
  await stock(id, { set: 9 });
  expect(await read(id)).toEqual({ stock: 9, counted_at: at() });
  expect((await moves(id)).slice(1)).toEqual([
    { before: 3, delta: 2, after: 5, reason: 'adjust' },
    { before: 5, delta: 4, after: 9, reason: 'adjust' },
  ]);
});

test('3개에서 5개를 빼면 0에서 멈추고 바뀐 만큼만 적는다', async () => {
  const id = await product(3);
  const res = (await stock(id, { add: -5 })).json();
  expect(res).toMatchObject({ before: 3, after: 0, delta: -3, clipped: true });
});

test('같은 숫자로 맞추면 기록이 늘지 않는다', async () => {
  const id = await product(3);
  expect((await stock(id, { set: 3 })).json()).toEqual({ before: 3, after: 3, delta: 0, clipped: false, movementId: null });
  expect(await moves(id)).toHaveLength(1);
});

test('두 휴대폰에서 동시에 1씩 20번 더하면 정확히 20이 늘어난다', async () => {
  const id = await product(3);
  await Promise.all(Array.from({ length: 20 }, () => stock(id, { add: 1 })));
  expect((await read(id)).stock).toBe(23);
});

test('같은 요청이 두 번 와도 한 번만 더한다', async () => {
  const id = await product(3);
  const request = randomUUID();
  await stock(id, { add: 10 }, request);
  await stock(id, { add: 10 }, request);
  expect((await read(id)).stock).toBe(13);
});

test('되돌리면 바로 앞의 숫자로 돌아가고, 두 번 되돌릴 수 없다', async () => {
  const id = await product(3);
  const { movementId } = (await stock(id, { set: 40 })).json();
  expect((await t.post('/api/stock/undo', { movementId })).json()).toMatchObject({ before: 40, after: 3, delta: -37 });
  expect((await read(id)).stock).toBe(3);
  expect((await moves(id)).at(-1)).toEqual({ before: 40, delta: -37, after: 3, reason: 'undo' });
  expect((await t.post('/api/stock/undo', { movementId })).statusCode).toBe(409);
});

test('첫 재고 확인을 되돌리면 다시 재고 미확인이다', async () => {
  const id = await product();
  const { movementId } = (await stock(id, { set: 12 })).json();
  await t.post('/api/stock/undo', { movementId });
  expect(await read(id)).toEqual({ stock: null, counted_at: null });
});

test('0에서 멈춘 것을 되돌려도 원래 숫자로 돌아간다', async () => {
  const id = await product(3);
  const { movementId } = (await stock(id, { add: -5 })).json();
  await t.post('/api/stock/undo', { movementId });
  expect((await read(id)).stock).toBe(3);
});

test('그 뒤에 다른 변경이 있었으면 되돌리기는 409', async () => {
  const id = await product(3);
  const { movementId } = (await stock(id, { set: 40 })).json();
  await stock(id, { add: 1 });
  const res = await t.post('/api/stock/undo', { movementId });
  expect(res.statusCode).toBe(409);
  expect(res.json().message).toBe('그 뒤에 재고가 또 바뀌었어요.');
  expect((await read(id)).stock).toBe(41);
});

test('999,999보다 크거나 정수가 아니거나 두 가지를 같이 보내면 400', async () => {
  const id = await product(3);
  for (const body of [{ set: 1_000_000 }, { set: 1.5 }, { set: -1 }, { set: '3' }, { set: null }, { add: 1_000_000 }, {}, { set: 3, add: 1 }]) {
    expect((await stock(id, body)).statusCode, JSON.stringify(body)).toBe(400);
  }
  const over = await stock(id, { add: 999_997 });
  expect(over.statusCode).toBe(400);
  expect(over.json().message).toBe('재고는 999,999개까지만 넣을 수 있어요.');
  expect((await read(id)).stock).toBe(3);
});

test('없는 상품은 404', async () => {
  expect((await stock(randomUUID(), { set: 3 })).statusCode).toBe(404);
  expect((await stock('nope', { set: 3 })).statusCode).toBe(404);
});

test('아무 순서로 200번 바꿔도 재고는 기록의 합과 같다', async () => {
  const id = await product(50);
  let seed = 7;
  const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 200; i++) {
    await inTx(t.db, (tx) =>
      changeStock(tx, { productId: id, reason: 'adjust', at: at(), ...(next(5) ? { add: next(41) - 20 } : { set: next(100) }) }),
    );
  }
  const sum = await t.one<{ n: number }>('select sum(delta)::int as n from stock_movement where product_id = $1', [id]);
  expect((await read(id)).stock).toBe(sum.n);
});

test('데이터베이스는 기록 없이 바뀐 재고를 받지 않는다', async () => {
  const id = await product(3);
  await expect(t.db.query('update product set stock = 5 where id = $1', [id])).rejects.toThrow('does not match its last movement');
  expect((await read(id)).stock).toBe(3);
});

test('재고를 고치는 SQL은 stock/change.ts에만 있다', async () => {
  const dir = new URL('../src/', import.meta.url);
  const files = (await readdir(dir, { recursive: true })).filter((f) => f.endsWith('.ts'));
  const hits: string[] = [];
  for (const f of files) {
    if (/update product\b[^;`']*\bset\b[^;`']*\bstock\s*=/i.test(await readFile(new URL(f, dir), 'utf8'))) hits.push(f);
  }
  expect(hits).toEqual(['stock/change.ts']);
});
