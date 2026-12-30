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
    counts: {},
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
  expect((await list()).at(-1)).toEqual({ id: 'none', name: '카테고리 없음', art: 'bag', subs: [], counts: {}, total: 1, low: 0 });
  expect((await t.get('/api/products?category=none')).json().map((p: { id: string }) => p.id)).toEqual([id]);
  await t.post('/api/products/erase', { ids: [id], stopRest: false });
  expect(await list()).toHaveLength(14);
});

test('카테고리를 추가하면 맨 끝에 나온다', async () => {
  const res = await t.post('/api/categories', { name: ' 건강식품 ', art: 'pill' });
  expect(res.statusCode).toBe(200);
  expect((await list()).at(-1)).toEqual({ id: res.json().id, name: '건강식품', art: 'pill', subs: [], counts: {}, total: 0, low: 0 });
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

/** [name, finer kind] of what is in a category, stopped ones too. */
const within = async (id: string) =>
  (await t.db.query<{ name: string; sub: string }>(`select name, sub from product where category_id = $1 order by name`, [id])).rows.map((p) => [p.name, p.sub]);
const undo = (id: string) => t.post(`/api/undo/${id}`);

test('종류마다 파는 상품이 몇 가지인지 나온다', async () => {
  const { id } = await byName('즉석식품');
  for (const [name, sub] of [['김치찌개', '국과 찌개'], ['된장찌개', '국과 찌개'], ['즉석밥', '밥과 죽'], ['아무거나', '']] as const) await add({ name, categoryId: id, sub });
  await t.post(`/api/products/${(await add({ name: '안 팔아요', categoryId: id, sub: '카레' })).json().id}/stop`);
  expect(await byName('즉석식품')).toMatchObject({ total: 4, counts: { '국과 찌개': 2, '밥과 죽': 1 } });
});

test('종류 이름을 바꾸면 상품이 따라가고, 빼면 종류 없이 남고, 새 종류는 끝에 붙는다. 되돌리면 모두 돌아온다', async () => {
  const before = await byName('고기와 생선');
  for (const [name, sub] of [['고등어', '생선과 해물'], ['스팸', '고기와 햄'], ['무엇', '']] as const) await add({ name, categoryId: before.id, sub });
  const res = await t.patch(`/api/categories/${before.id}`, { name: '고기, 생선', art: 'can', seen: before.subs, subs: [{ was: '생선과 해물', name: ' 생선 ' }, { name: '조개' }] });
  expect(res.statusCode).toBe(200);
  expect(await byName('고기, 생선')).toMatchObject({ id: before.id, art: 'can', subs: ['생선', '조개'], counts: { 생선: 1 }, total: 3 });
  expect(await within(before.id)).toEqual([['고등어', '생선'], ['무엇', ''], ['스팸', '']]);

  expect((await undo(res.json().undo)).statusCode).toBe(200);
  expect(await byName('고기와 생선')).toEqual({ ...before, total: 3, counts: { '생선과 해물': 1, '고기와 햄': 1 } });
  expect(await within(before.id)).toEqual([['고등어', '생선과 해물'], ['무엇', ''], ['스팸', '고기와 햄']]);
});

test('두 종류의 이름을 서로 바꿔도 상품이 섞이지 않고, 순서를 바꿔도 된다', async () => {
  const { id, subs: seen } = await byName('두부와 떡');
  await add({ name: '두부', categoryId: id, sub: '두부와 어묵' });
  await add({ name: '떡국떡', categoryId: id, sub: '떡' });
  const res = await t.patch(`/api/categories/${id}`, { seen, subs: [{ was: '떡', name: '두부와 어묵' }, { was: '두부와 어묵', name: '떡' }] });
  expect(await within(id)).toEqual([['두부', '떡'], ['떡국떡', '두부와 어묵']]);
  await undo(res.json().undo);
  expect(await within(id)).toEqual([['두부', '두부와 어묵'], ['떡국떡', '떡']]);
  expect((await byName('두부와 떡')).subs).toEqual(['두부와 어묵', '떡']);
});

test('같은 종류 두 개와 빈 종류, 본 적 없는 종류는 막는다', async () => {
  const { id, subs } = await byName('쌀과 가루');
  const save = async (list: object[]) => {
    const res = await t.patch(`/api/categories/${id}`, { seen: subs, subs: list });
    return [res.statusCode, res.json().message];
  };
  expect(await save([{ was: '가루', name: '가루' }, { name: '가 루' }])).toEqual([400, '같은 종류가 두 개 있어요']);
  expect(await save([{ name: ' ' }])).toEqual([400, '종류 이름을 넣어 주세요']);
  expect(await save([{ name: '!!' }])).toEqual([400, '종류 이름을 넣어 주세요']);
  expect(await save([{ was: '없는 것', name: '새것' }])).toEqual([409, '그 사이에 바뀌었어요. 다시 열어 주세요.']);
  expect(await save([{ was: '가루', name: '밀가루' }, { was: '가루', name: '쌀가루' }])).toEqual([409, '그 사이에 바뀌었어요. 다시 열어 주세요.']);
  expect((await t.patch(`/api/categories/${id}`, { subs: [] })).statusCode).toBe(400);
  expect((await byName('쌀과 가루')).subs).toEqual(subs);
});

test('다른 휴대폰이 그 사이에 넣은 종류를 모르고 지우지 않는다', async () => {
  const { id, subs: seen } = await byName('즉석식품');
  const kept = seen.map((name: string) => ({ was: name, name }));
  expect((await t.patch(`/api/categories/${id}`, { seen, subs: [...kept, { name: '도시락' }] })).statusCode).toBe(200);
  await add({ name: '김밥', categoryId: id, sub: '도시락' });

  const late = await t.patch(`/api/categories/${id}`, { seen, subs: [...kept, { name: '샐러드' }] });
  expect([late.statusCode, late.json().message]).toEqual([409, '그 사이에 바뀌었어요. 다시 열어 주세요.']);
  expect((await t.patch(`/api/categories/${id}`, { art: 'rice' })).statusCode).toBe(200);
  expect(await byName('즉석식품')).toMatchObject({ art: 'rice', subs: [...seen, '도시락'], counts: { 도시락: 1 } });
});

test('종류 이름을 되돌릴 때 그 사이에 들어온 상품은 종류 없이 남아서, 나중에 고칠 수 있다', async () => {
  const { id, subs: seen } = await byName('냉동식품');
  await add({ name: '왕만두', categoryId: id, sub: '만두' });
  const res = await t.patch(`/api/categories/${id}`, { seen, subs: seen.map((was: string) => ({ was, name: was === '만두' ? '교자' : was })) });
  const late = (await add({ name: '물만두', categoryId: id, sub: '교자' })).json().id;
  expect((await undo(res.json().undo)).statusCode).toBe(200);
  expect(await within(id)).toEqual([['물만두', ''], ['왕만두', '만두']]);
  expect((await t.patch(`/api/products/${late}`, { price: 59_900 })).statusCode).toBe(200);
});

test('상품이 있는 카테고리는 옮길 곳을 주면 지워지고, 되돌리면 같은 자리에 상품까지 돌아온다', async () => {
  const before = await byName('소스와 양념');
  const place = (await list()).findIndex((c: { id: string }) => c.id === before.id);
  await add({ name: '간장', categoryId: before.id, sub: '장' });
  const stopped = (await add({ name: '옛 간장', categoryId: before.id, sub: '소스' })).json().id;
  await t.post(`/api/products/${stopped}/stop`);
  const { id: to } = await byName('채소와 과일');
  const erase = (body?: object) => t.del(`/api/categories/${before.id}`, undefined, body);

  expect((await erase({ to: { categoryId: before.id, sub: '장' } })).statusCode).toBe(400);
  expect((await erase({ to: { categoryId: to, sub: '장' } })).statusCode).toBe(400);
  expect((await erase()).statusCode).toBe(409);

  const res = await erase({ to: { categoryId: to, sub: '' } });
  expect(res.json()).toEqual({ n: 1, undo: expect.any(String) });
  expect(await byName('소스와 양념')).toBeUndefined();
  expect(await within(to)).toEqual([['간장', ''], ['옛 간장', '']]);

  expect((await undo(res.json().undo)).statusCode).toBe(200);
  expect((await list())[place]).toEqual({ ...before, total: 1, counts: { 장: 1 } });
  expect(await within(before.id)).toEqual([['간장', '장'], ['옛 간장', '소스']]);
});

test('비어 있던 카테고리를 지웠다가 되돌리면 중지한 상품도 제자리로 간다', async () => {
  const { id } = (await t.post('/api/categories', { name: '차와 꿀', art: 'pill' })).json();
  await t.patch(`/api/categories/${id}`, { seen: [], subs: [{ name: '꿀' }] });
  const stopped = (await add({ name: '벌꿀', categoryId: id, sub: '꿀' })).json().id;
  await t.post(`/api/products/${stopped}/stop`);
  const { undo: back } = (await t.del(`/api/categories/${id}`)).json();
  expect((await t.get(`/api/products/${stopped}`)).json().categoryId).toBeNull();
  await undo(back);
  expect(await byName('차와 꿀')).toMatchObject({ id, subs: ['꿀'], art: 'pill' });
  expect(await within(id)).toEqual([['벌꿀', '꿀']]);
});

test('되돌리려는 이름을 그 사이에 다른 카테고리가 쓰면 되돌리지 않는다', async () => {
  const make = async (name: string) => (await t.post('/api/categories', { name, art: 'bag' })).json().id;
  const id = await make('캠핑');
  const { undo: back } = (await t.patch(`/api/categories/${id}`, { name: '여행' })).json();
  const other = await make('캠핑');
  const refused = await undo(back);
  expect([refused.statusCode, refused.json().message]).toEqual([409, '이미 있는 카테고리예요']);
  await t.del(`/api/categories/${other}`);
  expect((await undo(back)).statusCode).toBe(200);
  expect(await byName('캠핑')).toMatchObject({ id });

  const { undo: old } = (await t.patch(`/api/categories/${id}`, { name: '여행' })).json();
  await t.patch(`/api/categories/${id}`, { name: '나들이' });
  expect((await undo(old)).json().message).toBe('그 사이에 또 바뀌어서 되돌릴 수 없어요.');
});

test('처음부터 있던 카테고리를 지웠다가 같은 이름으로 만들면 세부 종류도 돌아온다', async () => {
  const { id, subs } = await byName('김치와 반찬');
  await t.del(`/api/categories/${id}`);
  await t.post('/api/categories', { name: '김치와 반찬', art: 'kimchi' });
  expect(await byName('김치와 반찬')).toMatchObject({ art: 'kimchi', subs });
  expect(subs).toHaveLength(3);
});
