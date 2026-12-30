import type { Category } from '@hana/core';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { inTx } from '../src/db';
import { mergeProducts } from '../src/setup/merge';
import { testApp, type TestApp } from './helpers';

let t: TestApp;
let snacks: Category;
let drinks: Category;
beforeEach(async () => {
  await t?.close();
  t = await testApp();
  const all: Category[] = (await t.get('/api/categories')).json();
  snacks = all.find((c) => c.name === '과자')!;
  drinks = all.find((c) => c.name === '음료')!;
});
afterAll(() => t.close());

const add = async (name: string, categoryId: string | null = snacks.id, sub = '') => (await t.post('/api/products', { name, categoryId, sub, count: 1 })).json().id as string;
/** Category and finer kind of each product, in the order asked. */
const places = async (ids: string[]) => {
  const { rows } = await t.db.query<{ place: string }>(
    `select concat_ws('/', coalesce(c.name, '-'), nullif(p.sub, '')) as place from unnest($1::uuid[]) with ordinality x(id, n) join product p on p.id = x.id left join category c on c.id = p.category_id order by n`,
    [ids],
  );
  return rows.map((r) => r.place);
};
const names = async (url: string): Promise<string[]> => (await t.get(url)).json().map((p: { name: string }) => p.name).sort();
const undo = (id: string) => t.post(`/api/undo/${id}`);

test('여러 상품을 옮기고 되돌리면 저마다 원래 자리로 돌아간다', async () => {
  const ids = [await add('식혜', snacks.id, '스낵'), await add('수정과'), await add('매실차', null)];
  const other = await add('새우칩', snacks.id, '스낵');
  const res = await t.post('/api/products/move', { ids, categoryId: drinks.id, sub: '탄산과 주스' });
  expect(res.statusCode).toBe(200);
  expect(res.json()).toEqual({ n: 3, undo: expect.any(String) });
  expect(await places([...ids, other])).toEqual(['음료/탄산과 주스', '음료/탄산과 주스', '음료/탄산과 주스', '과자/스낵']);

  expect((await undo(res.json().undo)).json()).toEqual({ n: 3 });
  expect(await places(ids)).toEqual(['과자/스낵', '과자', '-']);
});

test('묶였거나 없는 상품은 건너뛰고, 정말 옮긴 개수를 준다', async () => {
  const [a, b, c] = [await add('가'), await add('나'), await add('다')];
  await inTx(t.db, (tx) => mergeProducts(tx, a, [b], new Date(t.clock.at)));
  const res = await t.post('/api/products/move', { ids: [a, b, c, randomUUID()], categoryId: drinks.id, sub: '' });
  expect(res.json().n).toBe(2);
  expect(await places([a, b, c])).toEqual(['음료', '과자', '음료']);
  const none = await t.post('/api/products/move', { ids: [b, randomUUID()], categoryId: drinks.id, sub: '' });
  expect([none.statusCode, none.json()]).toEqual([409, { code: 'changed', message: '그 사이에 목록이 바뀌었어요. 다시 골라 주세요.' }]);
});

test('이미 거기 있는 상품만 고르면 되돌릴 것이 없다', async () => {
  const id = await add('식혜', drinks.id);
  expect((await t.post('/api/products/move', { ids: [id], categoryId: drinks.id, sub: '' })).json()).toEqual({ n: 1, undo: null });
});

test('없는 카테고리와 그 카테고리에 없는 종류로는 못 옮긴다', async () => {
  const id = await add('식혜');
  for (const place of [{ categoryId: randomUUID(), sub: '' }, { categoryId: drinks.id, sub: '스낵' }]) {
    expect((await t.post('/api/products/move', { ids: [id], ...place })).statusCode).toBe(400);
  }
  expect((await t.post('/api/products/move', { ids: [], categoryId: drinks.id, sub: '' })).statusCode).toBe(400);
  expect(await places([id])).toEqual(['과자']);
});

test('옮긴 뒤에 또 옮긴 상품은 되돌리지 않는다. 남은 것이 없으면 알려 준다', async () => {
  const [a, b] = [await add('가'), await add('나')];
  const { undo: first } = (await t.post('/api/products/move', { ids: [a, b], categoryId: drinks.id, sub: '' })).json();
  await t.patch(`/api/products/${a}`, { sub: '커피와 차' });
  expect((await undo(first)).json()).toEqual({ n: 1 });
  expect(await places([a, b])).toEqual(['음료/커피와 차', '과자']);

  const { undo: second } = (await t.post('/api/products/move', { ids: [b], categoryId: drinks.id, sub: '' })).json();
  await t.patch(`/api/products/${b}`, { categoryId: null });
  const late = await undo(second);
  expect([late.statusCode, late.json().message]).toEqual([409, '그 사이에 또 바뀌어서 되돌릴 수 없어요.']);
});

test('원래 있던 종류가 그 사이에 없어졌으면 카테고리로만 돌아간다', async () => {
  const id = await add('식혜', snacks.id, '스낵');
  const { undo: back } = (await t.post('/api/products/move', { ids: [id], categoryId: drinks.id, sub: '' })).json();
  await t.db.query(`update category set subs = array_remove(subs, '스낵') where id = $1`, [snacks.id]);
  await undo(back);
  expect(await places([id])).toEqual(['과자']);
});

test('여러 개를 판매 중지하고 되돌린다. 이미 중지한 것은 세지도 되살리지도 않는다', async () => {
  const [a, b, c] = [await add('가'), await add('나'), await add('다')];
  await t.post(`/api/products/${c}/stop`);
  t.clock.add(1000);
  const res = await t.post('/api/products/stop', { ids: [a, b, c] });
  expect(res.json()).toEqual({ n: 2, undo: expect.any(String) });
  expect(await names('/api/products?status=stopped')).toEqual(['가', '나', '다']);
  expect((await undo(res.json().undo)).json()).toEqual({ n: 2 });
  expect(await names('/api/products?status=stopped')).toEqual(['다']);
  expect(await names(`/api/products?category=${snacks.id}`)).toEqual(['가', '나']);
  expect((await t.post('/api/products/stop', { ids: [c] })).statusCode).toBe(409);
});

test('되돌리기는 한 번만 된다', async () => {
  const id = await add('식혜');
  const { undo: back } = (await t.post('/api/products/move', { ids: [id], categoryId: drinks.id, sub: '' })).json();
  expect((await undo(back)).statusCode).toBe(200);
  for (const gone of [back, randomUUID()]) {
    const res = await undo(gone);
    expect([res.statusCode, res.json().message]).toEqual([404, '되돌릴 것이 없어요.']);
  }
});
