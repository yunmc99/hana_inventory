import { afterAll, beforeAll, expect, test } from 'vitest';
import { testApp, type TestApp } from './helpers';

let t: TestApp;
beforeAll(async () => void (t = await testApp()));
afterAll(() => t.close());

const list = async () => (await t.get('/api/categories')).json();
const byName = async (name: string) => (await list()).find((c: { name: string }) => c.name === name);
const add = (body: object) => t.post('/api/products', body);

test('처음부터 14개가 있고 순서와 세부 종류가 정해져 있다', async () => {
  const all = await list();
  expect(all).toHaveLength(14);
  expect(all[0]).toEqual({
    id: expect.any(String),
    name: '과자',
    art: 'snack',
    subs: ['스낵', '초콜릿', '쿠키와 빵', '사탕과 젤리'],
    total: 0,
    low: 0,
  });
  expect(all.at(-1).name).toBe('생활용품');
});

test('low는 5개 이하만 세고 미확인과 판매 중지는 안 센다', async () => {
  const { id } = await byName('음료');
  for (const [name, count] of [['가', 0], ['나', 5], ['다', 6], ['라', undefined]] as const) await add({ name, count, categoryId: id });
  const stopped = (await add({ name: '마', count: 1, categoryId: id })).json().id;
  await t.post(`/api/products/${stopped}/stop`);
  expect(await byName('음료')).toMatchObject({ total: 4, low: 2 });
});

test('카테고리가 없는 상품이 있으면 맨 끝에 "카테고리 없음"이 나온다', async () => {
  const { id } = (await add({ name: '어디에도 없는 것' })).json();
  expect((await list()).at(-1)).toEqual({ id: 'none', name: '카테고리 없음', art: 'bag', subs: [], total: 1, low: 0 });
  expect((await t.get('/api/products?category=none')).json().map((p: { id: string }) => p.id)).toEqual([id]);
  await t.del(`/api/products/${id}`);
  expect(await list()).toHaveLength(14);
});

test('카테고리를 추가하면 맨 끝에 나온다', async () => {
  const res = await t.post('/api/categories', { name: ' 건강식품 ', art: 'pill' });
  expect(res.statusCode).toBe(200);
  expect((await list()).at(-1)).toEqual({ id: res.json().id, name: '건강식품', art: 'pill', subs: [], total: 0, low: 0 });
});

test('빈 이름과 이미 있는 이름은 막는다', async () => {
  expect((await t.post('/api/categories', { name: ' ', art: 'bag' })).json().message).toBe('이름을 넣어 주세요');
  const same = await t.post('/api/categories', { name: '과 자', art: 'bag' });
  expect(same.statusCode).toBe(409);
  expect(same.json().message).toBe('이미 있는 카테고리예요');
  expect((await t.post('/api/categories', { name: '새것', art: 'nope' })).statusCode).toBe(400);
});

test('이름과 그림을 바꾼다. 자기 이름 그대로는 괜찮고 남의 이름은 안 된다', async () => {
  const { id } = await byName('김과 건어물');
  expect((await t.patch(`/api/categories/${id}`, { name: '김과 건어물', art: 'fish' })).statusCode).toBe(200);
  expect(await byName('김과 건어물')).toMatchObject({ id, art: 'fish' });
  expect((await t.patch(`/api/categories/${id}`, { name: '과자' })).json().message).toBe('이미 있는 카테고리예요');
});

test('상품이 있는 카테고리는 못 지우고, 비우면 지워진다', async () => {
  const { id } = await byName('아이스크림');
  const a = (await add({ name: '메로나', categoryId: id })).json().id;
  const b = (await add({ name: '비비빅', categoryId: id })).json().id;
  const res = await t.del(`/api/categories/${id}`);
  expect(res.statusCode).toBe(409);
  expect(res.json().message).toBe('상품 2가지를 다른 카테고리로 옮기면 지울 수 있어요.');
  await t.patch(`/api/products/${a}`, { categoryId: (await byName('과자')).id });
  await t.post(`/api/products/${b}/stop`);
  expect((await t.del(`/api/categories/${id}`)).statusCode).toBe(200);
  expect(await byName('아이스크림')).toBeUndefined();
  expect((await t.get(`/api/products/${b}`)).json().categoryId).toBeNull();
});

test('처음부터 있던 카테고리를 지웠다가 같은 이름으로 만들면 세부 종류도 돌아온다', async () => {
  const { id, subs } = await byName('김치와 반찬');
  await t.del(`/api/categories/${id}`);
  await t.post('/api/categories', { name: '김치와 반찬', art: 'kimchi' });
  expect(await byName('김치와 반찬')).toMatchObject({ art: 'kimchi', subs });
  expect(subs).toHaveLength(3);
});
