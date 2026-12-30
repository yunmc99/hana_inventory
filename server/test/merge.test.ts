import { randomUUID } from 'node:crypto';
import { codeKey, nameKey, type ProductDetail } from '@hana/core';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { inTx } from '../src/db';
import { refreshSearch } from '../src/products/search';
import { mergeProducts } from '../src/setup/merge';
import { testApp, type TestApp } from './helpers';

let t: TestApp;
let snacks: string;
beforeAll(async () => {
  t = await testApp();
  snacks = (await t.get('/api/categories')).json()[0].id;
});
beforeEach(async () => {
  await t.db.query('truncate product, supplier, merge_log, group_suggestion cascade');
});
afterAll(() => t.close());

async function add(name: string, more: object = {}): Promise<string> {
  t.clock.add(1000);
  const res = await t.post('/api/products', { name, ...more });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().id;
}
async function buyFrom(productId: string, supplier: string, code: string, name: string, size = ''): Promise<string> {
  return inTx(t.db, async (tx) => {
    const s = await tx.query('insert into supplier (name, name_key) values ($1, $2) on conflict (name_key) do update set name = excluded.name returning id', [supplier, nameKey(supplier)]);
    const i = await tx.query('insert into supplier_item (supplier_id, code, code_key, name, size, per_box, product_id) values ($1, $2, $3, $4, $5, 20, $6) returning id', [
      s.rows[0].id,
      code,
      codeKey(code),
      name,
      size,
      productId,
    ]);
    await tx.query(`insert into price_history (supplier_item_id, unit, unit_price, each_price, on_date, source) values ($1, 'box', 200000, 10000, '2026-10-17', 'import')`, [i.rows[0].id]);
    await refreshSearch(tx, productId);
    return i.rows[0].id;
  });
}
const detail = async (id: string): Promise<ProductDetail> => (await t.get(`/api/products/${id}`)).json();
const merge = (keep: string, ...others: string[]) => inTx(t.db, (tx) => mergeProducts(tx, keep, others, new Date(t.clock.at)));
const undo = (body: object) => t.post('/api/setup/undo', body);
const found = async (q: string) => (await t.get(`/api/search?q=${encodeURIComponent(q)}`)).json().map((p: { id: string }) => p.id);

test('묶으면 바코드와 거래처 상품이 모두 옮겨가고 이름은 남긴 상품의 것', async () => {
  const a = await add('신라면', { barcode: '036000291452' });
  const b = await add('농심)신라면 멀티', { barcode: '8801043032100' });
  await buyFrom(a, '가나상사', 'G-10', '신라면');
  await buyFrom(b, '다라유통', 'D 77', 'NS 신라면 4입');
  await merge(a, b);
  const p = await detail(a);
  expect(p.name).toBe('신라면');
  expect(p.barcodes).toEqual(['036000291452', '8801043032100']);
  expect(p.items.map((i) => i.supplier)).toEqual(['가나상사', '다라유통']);
  expect(p.history).toHaveLength(2);
  expect((await t.get('/api/scan/8801043032100')).json().product.id).toBe(a);
  expect(await found('신라면')).toEqual([a]);
  expect(await found('4입')).toEqual([a]);
});

test('둘 다 센 상품이면 재고를 더하고 이유는 merge', async () => {
  const [a, b] = [await add('신라면', { count: 12 }), await add('신라면 멀티', { count: 8 })];
  const { mergeId, stock } = await merge(a, b);
  expect(stock).toBe(20);
  expect((await detail(a)).stock).toBe(20);
  expect(await t.one('select before, after, reason, ref from stock_movement where product_id = $1 order by id desc limit 1', [a])).toEqual({
    before: 12,
    after: 20,
    reason: 'merge',
    ref: mergeId,
  });
});

test('하나라도 안 셌으면 재고 미확인', async () => {
  const [a, b, c] = [await add('가', { count: 12 }), await add('나', { count: 8 }), await add('다')];
  expect((await merge(a, b, c)).stock).toBeNull();
  expect((await detail(a)).stock).toBeNull();
});

test('되돌리면 바코드, 거래처 상품, 재고가 처음과 같다', async () => {
  const a = await add('신라면', { barcode: '036000291452', count: 12 });
  const b = await add('신라면 멀티', { barcode: '8801043032100' });
  await buyFrom(a, '가나상사', 'G-10', '신라면');
  await buyFrom(b, '다라유통', 'D 77', '신라면 4입');
  const before = [await detail(a), await detail(b)];
  const counted = await t.one('select counted_at from product where id = $1', [a]);
  const { mergeId } = await merge(a, b);
  expect((await undo({ mergeId })).statusCode).toBe(200);
  expect([await detail(a), await detail(b)]).toEqual(before);
  expect(await t.one('select counted_at from product where id = $1', [a])).toEqual(counted);
  expect(await found('4입')).toEqual([b]);
  const twice = await undo({ mergeId });
  expect(twice.statusCode).toBe(409);
  expect(twice.json().message).toBe('이미 되돌렸어요.');
});

test('묶은 뒤에 재고가 바뀌었으면 되돌리기는 409', async () => {
  const [a, b] = [await add('가', { count: 12 }), await add('나', { count: 8 })];
  const { mergeId } = await merge(a, b);
  await t.post(`/api/products/${a}/stock`, { add: 1 });
  const res = await undo({ mergeId });
  expect(res.statusCode).toBe(409);
  expect(res.json().message).toBe('그 뒤에 재고가 또 바뀌었어요.');
  expect((await detail(a)).stock).toBe(21);
});

test('안 센 상품끼리 묶고 나서 세었어도 되돌리기는 409', async () => {
  const [a, b] = [await add('가'), await add('나')];
  const { mergeId } = await merge(a, b);
  await t.post(`/api/products/${a}/stock`, { set: 9 });
  expect((await undo({ mergeId })).statusCode).toBe(409);
});

test('묶여서 사라진 상품 주소로 들어가면 합쳐진 상품이 나오고, 거기에 쓰는 것은 409', async () => {
  const [a, b, c] = [await add('가', { count: 1 }), await add('나', { count: 2 }), await add('다', { count: 3 })];
  await merge(b, c);
  await merge(a, b);
  expect((await detail(c)).id).toBe(a);
  expect((await detail(a)).stock).toBe(6);
  for (const res of [
    await t.post(`/api/products/${b}/stock`, { set: 3 }),
    await t.patch(`/api/products/${b}`, { name: '다른 이름' }),
    await t.post(`/api/products/${b}/barcodes`, { raw: '036000291452' }),
  ]) {
    expect(res.statusCode).toBe(409);
    expect(res.json().message).toBe('다른 상품과 묶였어요. 다시 열어 주세요.');
  }
});

test('나중 것부터 되돌려야 한다. 먼저 묶은 것은 409', async () => {
  const [a, b, c] = [await add('가', { count: 1 }), await add('나', { count: 2 }), await add('다', { count: 3 })];
  const first = await merge(b, c);
  const second = await merge(a, b);
  expect((await undo({ mergeId: first.mergeId })).statusCode).toBe(409);
  expect((await undo({ mergeId: second.mergeId })).statusCode).toBe(200);
  expect((await undo({ mergeId: first.mergeId })).statusCode).toBe(200);
  expect([(await detail(a)).stock, (await detail(b)).stock, (await detail(c)).stock]).toEqual([1, 2, 3]);
});

test('자기 자신이나 판매 중지한 상품과는 못 묶는다', async () => {
  const [a, b] = [await add('가'), await add('나')];
  await expect(merge(a, a)).rejects.toThrow();
  await t.post(`/api/products/${b}/stop`);
  await expect(merge(a, b)).rejects.toThrow('판매 중지한 상품은 묶을 수 없어요.');
});

test('모르는 바코드를 있는 상품에 묶는다. 재고는 그대로다', async () => {
  const a = await add('신라면', { barcode: '036000291452', count: 12 });
  const other = await add('새우깡');
  expect((await t.post(`/api/products/${a}/barcodes`, { raw: '8801043032100' })).statusCode).toBe(200);
  expect((await t.get('/api/scan/8801043032100')).json().product).toMatchObject({ id: a, name: '신라면', stock: 12 });
  const res = await t.post(`/api/products/${other}/barcodes`, { raw: '8801043032100' });
  expect(res.statusCode).toBe(409);
  expect(res.json().message).toBe('이미 "신라면"에 있는 바코드예요.');
});

test('바코드를 떼어 옮겨도 거래처 상품과 가격은 남고, 거래처 상품을 옮기면 가격이 따라간다', async () => {
  const a = await add('신라면', { barcode: '036000291452' });
  const b = await add('새우깡');
  const item = await buyFrom(a, '가나상사', 'G-10', '농심)새우깡');
  expect((await t.post('/api/barcodes/036000291452/move', { productId: b })).json()).toEqual({ productId: b });
  expect(await detail(a)).toMatchObject({ barcodes: [], items: [{ id: item }], history: [expect.anything()] });
  expect((await detail(b)).barcodes).toEqual(['036000291452']);

  await t.post(`/api/supplier-items/${item}/move`, { productId: b });
  expect(await detail(a)).toMatchObject({ items: [], history: [] });
  expect(await detail(b)).toMatchObject({ items: [{ id: item, last: { unitPrice: 200000 } }], history: [{ supplier: '가나상사' }] });
  expect(await found('농심')).toEqual([b]);
});

test('떼어서 새 상품으로 만들면 재고 미확인으로 시작한다', async () => {
  const a = await add('신라면', { size: '120g', categoryId: snacks, sub: '스낵', barcode: '036000291452', count: 12 });
  const item = await buyFrom(a, '가나상사', 'G-10', '신라면 컵', '12/65g');
  const one = (await t.post('/api/barcodes/036000291452/move', { productId: null })).json().productId;
  expect(await detail(one)).toMatchObject({ name: '신라면', size: '120g', categoryId: snacks, sub: '스낵', stock: null, barcodes: ['036000291452'] });
  const two = (await t.post(`/api/supplier-items/${item}/move`, { productId: null })).json().productId;
  expect(await detail(two)).toMatchObject({ name: '신라면 컵', size: '12/65g', categoryId: snacks, stock: null, perBox: 20 });
  expect((await detail(a)).stock).toBe(12);
  expect((await t.post('/api/barcodes/8801043032100/move', { productId: null })).statusCode).toBe(404);
  expect((await t.post(`/api/supplier-items/${randomUUID()}/move`, { productId: null })).statusCode).toBe(404);
});

async function group(...ids: string[]): Promise<string> {
  return (await t.one<{ id: string }>('insert into group_suggestion (product_ids, sort) values ($1, (select count(*) from group_suggestion)) returning id', [ids])).id;
}
const groups = async () => (await t.get('/api/setup/groups')).json();

test('묶기 후보에 거래처와 재고가 나오고, 규격이 다른 줄은 differs가 true', async () => {
  const a = await add('신라면', { size: '4/4/120G', count: 3, categoryId: snacks, sub: '스낵' });
  const b = await add('신라면 멀티', { size: '4/4/4.23 OZ' });
  const c = await add('신라면 큰컵', { size: '8X400 G' });
  await buyFrom(a, '가나상사', 'G-10', '신라면');
  await buyFrom(b, '다라유통', 'D 77', '신라면');
  const id = await group(a, b, c);
  expect(await groups()).toEqual([
    {
      id,
      name: '신라면',
      size: '4/4/120G',
      art: 'snack',
      rows: [
        { productId: a, supplier: '가나상사', name: '신라면', size: '4/4/120G', stock: 3, differs: false },
        { productId: b, supplier: '다라유통', name: '신라면 멀티', size: '4/4/4.23 OZ', stock: null, differs: false },
        { productId: c, supplier: '', name: '신라면 큰컵', size: '8X400 G', stock: null, differs: true },
      ],
    },
  ]);
});

test('후보에서 고른 것만 묶고, 먼저 등록한 상품이 남는다', async () => {
  const [a, b, c] = [await add('가', { count: 1 }), await add('나', { count: 2 }), await add('다')];
  const id = await group(c, b, a);
  const res = (await t.post(`/api/setup/groups/${id}/merge`, { productIds: [b, a] })).json();
  expect(res).toEqual({ mergeId: expect.any(String), keepId: a, stock: 3 });
  expect(await groups()).toEqual([]);
  expect((await detail(c)).id).toBe(c);
  await undo({ mergeId: res.mergeId });
  expect((await groups())[0].rows).toHaveLength(3);
  expect((await detail(b)).id).toBe(b);
});

test('안 고른 상품이 둘 이상 남으면 그것끼리 다시 묻는다', async () => {
  const ids = [await add('가 120g'), await add('나 120g'), await add('가 400g'), await add('나 400g')];
  const id = await group(...ids);
  const { mergeId } = (await t.post(`/api/setup/groups/${id}/merge`, { productIds: ids.slice(0, 2) })).json();
  expect((await groups())[0]).toMatchObject({ id, name: '가 400g', rows: [{ productId: ids[2] }, { productId: ids[3] }] });
  await undo({ mergeId });
  expect((await groups())[0].rows).toHaveLength(4);
});

test('한 개만 고르고 묶기를 누르면 separate로 끝나고, 되돌리면 다시 나온다', async () => {
  const [a, b] = [await add('가'), await add('나')];
  const id = await group(a, b);
  expect((await t.post(`/api/setup/groups/${id}/merge`, { productIds: [a] })).json()).toEqual({ mergeId: null, keepId: null, stock: null });
  expect(await t.one('select state from group_suggestion where id = $1', [id])).toEqual({ state: 'separate' });
  expect(await groups()).toEqual([]);
  await undo({ groupId: id });
  expect(await groups()).toHaveLength(1);
  await t.post(`/api/setup/groups/${id}/separate`);
  expect(await groups()).toEqual([]);
});

test('나중에를 누르면 맨 뒤로 간다', async () => {
  const one = await group(await add('가'), await add('나'));
  const two = await group(await add('다'), await add('라'));
  await t.post(`/api/setup/groups/${one}/later`);
  expect((await groups()).map((g: { id: string }) => g.id)).toEqual([two, one]);
});

test('후보에 없는 상품은 못 묶고, 상품이 하나만 남은 후보는 안 나온다', async () => {
  const [a, b, c] = [await add('가'), await add('나'), await add('다')];
  const id = await group(a, b);
  expect((await t.post(`/api/setup/groups/${id}/merge`, { productIds: [a, c] })).statusCode).toBe(400);
  await t.post(`/api/products/${b}/stop`);
  expect(await groups()).toEqual([]);
});

test('첫 재고 확인: 안 센 상품이 카테고리 순서로 나오고 몇 개 남았는지 센다', async () => {
  const drinks = (await t.get('/api/categories')).json().find((c: { name: string }) => c.name === '음료').id;
  await add('없는 카테고리');
  await add('콜라', { categoryId: drinks });
  await add('새우깡', { categoryId: snacks });
  await add('초코파이', { categoryId: snacks, count: 4 });
  const stopped = await add('안 파는 것');
  await t.post(`/api/products/${stopped}/stop`);

  const all = (await t.get('/api/setup/count')).json();
  expect(all).toMatchObject({
    total: 4,
    done: 1,
    categories: [
      { id: snacks, name: '과자', art: 'snack', left: 1 },
      { id: drinks, name: '음료', art: 'can', left: 1 },
      { id: 'none', name: '카테고리 없음', art: 'bag', left: 1 },
    ],
  });
  expect(all.rows.map((p: { name: string }) => p.name)).toEqual(['새우깡', '콜라', '없는 카테고리']);
  const one = (await t.get(`/api/setup/count?categoryId=${drinks}`)).json();
  expect(one.rows.map((p: { name: string }) => p.name)).toEqual(['콜라']);
  expect(one.total).toBe(4);
});
