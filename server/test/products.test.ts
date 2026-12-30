import { randomUUID } from 'node:crypto';
import type { ProductDetail, ProductRow } from '@hana/core';
import { codeKey, nameKey } from '@hana/core';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { inTx } from '../src/db';
import { refreshSearch } from '../src/products/search';
import { testApp, type TestApp } from './helpers';
import { shop } from './shop';

let t: TestApp;
let snacks: string;
beforeAll(async () => {
  t = await testApp();
  snacks = (await t.get('/api/categories')).json()[0].id;
});
beforeEach(() => t.db.query('truncate product, supplier cascade'));
afterAll(() => t.close());

async function add(body: object): Promise<string> {
  const res = await t.post('/api/products', body);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().id;
}
const detail = async (id: string): Promise<ProductDetail> => (await t.get(`/api/products/${id}`)).json();
const names = async (url: string) => (await t.get(url)).json().map((p: ProductRow) => p.name);
const scan = async (raw: string) => (await t.get(`/api/scan/${encodeURIComponent(raw)}`)).json();

/** What the import will do for one row of the supplier table. */
async function buyFrom(productId: string, item: { supplier: string; code: string; name: string; en?: string; price: number; perBox: number; date: string }) {
  await inTx(t.db, async (tx) => {
    const s = await tx.query('insert into supplier (name, name_key) values ($1, $2) on conflict (name_key) do update set name = excluded.name returning id', [
      item.supplier,
      nameKey(item.supplier),
    ]);
    const i = await tx.query(
      'insert into supplier_item (supplier_id, code, code_key, name, name_en, per_box, product_id) values ($1, $2, $3, $4, $5, $6, $7) returning id',
      [s.rows[0].id, item.code, codeKey(item.code), item.name, item.en ?? null, item.perBox, productId],
    );
    await tx.query(`insert into price_history (supplier_item_id, unit, unit_price, each_price, on_date, source) values ($1, 'box', $2, $3, $4, 'import')`, [
      i.rows[0].id,
      item.price,
      Math.round(item.price / item.perBox),
      item.date,
    ]);
    await refreshSearch(tx, productId);
  });
}

test('이름만으로 등록되고, 재고는 미확인이다', async () => {
  const id = await add({ name: ' 새우깡 ' });
  expect(await detail(id)).toEqual({
    id,
    name: '새우깡',
    size: '',
    art: 'bag',
    photoId: null,
    categoryId: null,
    sub: '',
    stock: null,
    perBox: null,
    stoppedAt: null,
    countedAt: null,
    price: null,
    barcodes: [],
    items: [],
    history: [],
  });
});

test('마지막으로 센 날이 나온다', async () => {
  const id = await add({ name: '세는 상품', count: 4 });
  expect((await detail(id)).countedAt).toBe(new Date(t.clock.at).toISOString());
});

test('이름이 비면 등록하지 않는다', async () => {
  for (const body of [{}, { name: '  ' }]) {
    const res = await t.post('/api/products', body);
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toBe('이름을 넣어 주세요');
  }
});

test('개수를 같이 넣으면 그 개수로 시작하고 이유는 register', async () => {
  const id = await add({ name: '새우깡', size: '75g', categoryId: snacks, sub: '스낵', price: 14900, perBox: 20, count: 40, barcode: '036000291452' });
  expect(await detail(id)).toMatchObject({ stock: 40, art: 'snack', price: 14900, perBox: 20, barcodes: ['036000291452'] });
  expect(await t.one('select before, after, reason from stock_movement where product_id = $1', [id])).toEqual({ before: null, after: 40, reason: 'register' });
});

test('이미 다른 상품에 있는 바코드면 409와 그 상품 이름이고, 아무것도 안 만든다', async () => {
  await add({ name: '새우깡', barcode: '036000291452' });
  const res = await t.post('/api/products', { name: '다른 것', barcode: '0036000291452' });
  expect(res.statusCode).toBe(409);
  expect(res.json().message).toBe('이미 "새우깡"에 있는 바코드예요.');
  expect(await t.one('select count(*)::int as n from product')).toEqual({ n: 1 });
});

test('고친 것만 바뀌고, 비울 수 있는 것은 비워진다', async () => {
  const id = await add({ name: '새우깡', size: '75g', price: 14900, perBox: 20 });
  await t.patch(`/api/products/${id}`, { name: '매운새우깡', price: null });
  expect(await detail(id)).toMatchObject({ name: '매운새우깡', size: '75g', price: null, perBox: 20 });
  expect((await t.patch(`/api/products/${id}`, { name: '' })).json().message).toBe('이름을 넣어 주세요');
  expect((await t.patch(`/api/products/${id}`, { perBox: 0 })).statusCode).toBe(400);
  expect((await t.patch(`/api/products/${id}`, { stock: 5 })).statusCode).toBe(400);
  expect((await t.patch(`/api/products/${id}`, { categoryId: randomUUID() })).statusCode).toBe(400);
});

test('없는 상품은 404', async () => {
  expect((await t.get(`/api/products/${randomUUID()}`)).statusCode).toBe(404);
  expect((await t.get('/api/products/nope')).statusCode).toBe(404);
  expect((await t.patch(`/api/products/${randomUUID()}`, { name: '가' })).statusCode).toBe(404);
});

const upload = (id: string, bytes: Buffer) => {
  const form = new FormData();
  form.append('photo', new Blob([new Uint8Array(bytes)]), 'photo.jpg');
  return t.upload(`/api/products/${id}/photo`, form);
};

test('사진을 넣으면 800px로 줄여서 보관하고, 로그인 없이는 볼 수 없다', async () => {
  const id = await add({ name: '새우깡' });
  const big = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#c33' } }).jpeg().toBuffer();
  expect((await upload(id, big)).statusCode).toBe(200);
  const { photoId } = await detail(id);
  const file = await t.get(`/api/files/${photoId}`);
  expect(file.headers['content-type']).toBe('image/jpeg');
  expect(await sharp(file.rawPayload).metadata()).toMatchObject({ width: 800, height: 533 });
  expect((await t.as(null).get(`/api/files/${photoId}`)).statusCode).toBe(401);

  await upload(id, big);
  expect(await t.one('select count(*)::int as n from file')).toEqual({ n: 1 });
});

test('사진이 아닌 파일은 400', async () => {
  const id = await add({ name: '새우깡' });
  const res = await upload(id, Buffer.from('not a picture'));
  expect(res.statusCode).toBe(400);
  expect(res.json().message).toBe('사진 파일이 아니에요.');
  expect((await detail(id)).photoId).toBeNull();
});

test('20MB보다 큰 파일은 413', async () => {
  const id = await add({ name: '새우깡' });
  const res = await upload(id, Buffer.alloc(21 * 1024 * 1024));
  expect(res.statusCode).toBe(413);
  expect(res.json().message).toBe('파일이 너무 커요. 20MB까지 돼요.');
});

test('세부 종류는 그 카테고리에 있는 것만 되고, 카테고리를 바꾸면 비워진다', async () => {
  const res = await t.post('/api/products', { name: '새우깡', categoryId: snacks, sub: '만두' });
  expect(res.statusCode).toBe(400);
  expect(res.json().message).toBe('그 카테고리에 없는 종류예요.');
  const id = await add({ name: '새우깡', categoryId: snacks, sub: '스낵' });
  const drinks = (await t.get('/api/categories')).json().find((c: { name: string }) => c.name === '음료').id;
  await t.patch(`/api/products/${id}`, { categoryId: drinks });
  expect(await detail(id)).toMatchObject({ categoryId: drinks, sub: '', art: 'can' });
});

test('스캔: 등록한 바코드의 어떤 표기로 찍어도 같은 상품', async () => {
  const id = await add({ name: '새우깡', barcode: '036000291452' });
  for (const raw of ['036000291452', '0036000291452', '36000291452']) expect((await scan(raw)).product.id).toBe(id);
});

test('스캔: 모르는 바코드', async () => {
  expect(await scan('8801043032100')).toEqual({ product: null, key: '08801043032100', suggest: null, fromInvoice: null });
});

test('스캔: 박스와 낱개 바코드가 짝이면 권하기만 한다', async () => {
  const id = await add({ name: '새우깡', barcode: '036000291452' });
  expect(await scan('10036000291459')).toMatchObject({ product: null, suggest: { id } });
  await t.del(`/api/products/${id}`);
  const box = await add({ name: '새우깡', barcode: '10036000291459' });
  expect(await scan('036000291452')).toMatchObject({ product: null, suggest: { id: box } });
});

test('거래처별 마지막 가격과 기록이 최근 날짜부터 나온다', async () => {
  const id = await add({ name: '새우깡' });
  await buyFrom(id, { supplier: '가나상사', code: 'G-10', name: '농심)새우깡', price: 220000, perBox: 20, date: '2026-10-17' });
  await buyFrom(id, { supplier: '다라유통', code: 'D 77', name: '새우깡 75G', price: 210000, perBox: 20, date: '2026-11-07' });
  const p = await detail(id);
  expect(p.items.map((i) => [i.supplier, i.code, i.last])).toEqual([
    ['가나상사', 'G-10', { unit: 'box', unitPrice: 220000, eachPrice: 11000, date: '2026-10-17' }],
    ['다라유통', 'D 77', { unit: 'box', unitPrice: 210000, eachPrice: 10500, date: '2026-11-07' }],
  ]);
  expect(p.history.map((h) => [h.date, h.supplier, h.eachPrice, h.kind])).toEqual([
    ['2026-11-07', '다라유통', 10500, 'import'],
    ['2026-10-17', '가나상사', 11000, 'import'],
  ]);
});

test('검색: 띄어쓰기, 바코드, 거래처 상품코드, 카테고리, 영문 이름으로 찾는다', async () => {
  const id = await add({ name: '신라면', barcode: '036000291452' });
  await add({ name: '새우깡', categoryId: snacks, sub: '스낵' });
  await buyFrom(id, { supplier: '가나상사', code: 'G-10', name: '농심)신라면 멀티', en: 'Shin Ramyun', price: 220000, perBox: 4, date: '2026-10-17' });
  for (const q of ['신 라면', '036000291452', '1452', 'g-10', 'shin ram', '멀티']) expect(await names(`/api/search?q=${encodeURIComponent(q)}`), q).toEqual(['신라면']);
  for (const q of ['과자', '스낵']) expect(await names(`/api/search?q=${encodeURIComponent(q)}`), q).toEqual(['새우깡']);
  for (const q of ['', ' ', '%', '_', '없는것']) expect(await names(`/api/search?q=${encodeURIComponent(q)}`), q).toEqual([]);
});

test('검색: 이름이 똑같은 것, 그 말로 시작하는 것, 들어 있는 것 순서', async () => {
  for (const name of ['매운 새우깡', '새우깡 대용량', '새우깡']) await add({ name });
  expect(await names(`/api/search?q=${encodeURIComponent('새우깡')}`)).toEqual(['새우깡', '새우깡 대용량', '매운 새우깡']);
});

test('이름을 고치면 새 이름으로 찾아진다', async () => {
  const id = await add({ name: '새우깡' });
  await t.patch(`/api/products/${id}`, { name: '고래밥' });
  expect(await names(`/api/search?q=${encodeURIComponent('고래')}`)).toEqual(['고래밥']);
  expect(await names(`/api/search?q=${encodeURIComponent('새우')}`)).toEqual([]);
});

test('비슷한 상품을 가까운 순서로 5개까지 권한다', async () => {
  for (const name of ['신라면', '신라면 블랙', '새우깡', '안성탕면', '진라면']) await add({ name });
  const found = await names(`/api/similar?name=${encodeURIComponent('농심)신라면 (4P)')}&size=`);
  expect(found[0]).toBe('신라면');
  expect(found).toContain('신라면 블랙');
  expect(found).not.toContain('새우깡');
  expect(found.length).toBeLessThanOrEqual(5);
});

test('적은 순: 0, 3, 5, 미확인. 많은 순: 5, 3, 0, 미확인', async () => {
  for (const [name, count] of [['다섯', 5], ['모름', undefined], ['영', 0], ['셋', 3]] as const) await add({ name, count, categoryId: snacks, sub: name === '셋' ? '스낵' : '' });
  expect(await names(`/api/products?category=${snacks}&sort=low`)).toEqual(['영', '셋', '다섯', '모름']);
  expect(await names(`/api/products?category=${snacks}`)).toEqual(['영', '셋', '다섯', '모름']);
  expect(await names(`/api/products?category=${snacks}&sort=high`)).toEqual(['다섯', '셋', '영', '모름']);
  expect(await names(`/api/products?category=${snacks}&sort=name`)).toEqual(['다섯', '모름', '셋', '영']);
  expect(await names(`/api/products?category=${snacks}&sub=${encodeURIComponent('스낵')}`)).toEqual(['셋']);
});

test('판매 중지하면 목록, 검색, 추천에서 빠지고 중지 목록에 나온다. 스캔하면 나온다', async () => {
  const id = await add({ name: '새우깡', categoryId: snacks, barcode: '036000291452' });
  await t.post(`/api/products/${id}/stop`);
  expect(await names(`/api/products?category=${snacks}`)).toEqual([]);
  expect(await names(`/api/search?q=${encodeURIComponent('새우깡')}`)).toEqual([]);
  expect(await names(`/api/similar?name=${encodeURIComponent('새우깡')}`)).toEqual([]);
  expect((await scan('10036000291459')).suggest).toBeNull();
  const stopped = (await t.get('/api/products?status=stopped')).json();
  expect(stopped).toEqual([expect.objectContaining({ id, stoppedAt: '2026-12-29T15:00:00.000Z' })]);
  expect((await scan('036000291452')).product).toMatchObject({ id, stoppedAt: expect.any(String) });
  await t.post(`/api/products/${id}/resume`);
  expect(await names(`/api/products?category=${snacks}`)).toEqual(['새우깡']);
});

test('기록이 없는 상품만 지울 수 있고, 지우면 바코드를 다시 쓸 수 있다', async () => {
  const kept = await add({ name: '신라면' });
  const s = shop(t);
  await s.ordered([[await s.sells(kept, '가나상사', 220_000), 2]]);
  const res = await t.del(`/api/products/${kept}`);
  expect(res.statusCode).toBe(409);
  expect(res.json().message).toBe('입고나 발주 기록이 있어서 지울 수 없어요. 판매 중지를 쓰세요.');

  const id = await add({ name: '잘못 넣음', barcode: '036000291452', count: 3 });
  expect((await t.del(`/api/products/${id}`)).statusCode).toBe(200);
  expect((await t.get(`/api/products/${id}`)).statusCode).toBe(404);
  expect((await t.del(`/api/products/${id}`)).statusCode).toBe(404);
  await add({ name: '새우깡', barcode: '036000291452' });
});
