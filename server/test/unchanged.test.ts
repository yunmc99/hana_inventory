import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { openSession } from '../src/auth/session';
import { testApp, type TestApp } from './helpers';
import { shop } from './shop';

let t: TestApp;
let s: ReturnType<typeof shop>;
let authorization: string;
beforeAll(async () => {
  t = await testApp();
  s = shop(t);
  authorization = `Bearer ${await openSession(t.db, new Date(t.clock.at))}`;
});
afterAll(() => t.close());
const get = (url: string, headers: Record<string, string> = {}) => t.app.inject({ url, headers: { authorization, ...headers } });

test('바뀐 게 없으면 목록을 다시 안 보내고, 바뀌면 보낸다', async () => {
  const id = await s.add('새우칩', 3);
  // The other test files change the same PostgreSQL while this one runs, which only means one more full answer.
  let tag = '';
  await expect
    .poll(async () => {
      tag = (await get('/api/products')).headers.etag as string;
      const again = await get('/api/products', { 'if-none-match': tag });
      return [again.statusCode, again.body];
    }, { timeout: 10_000 })
    .toEqual([304, '']);

  expect((await t.post(`/api/products/${id}/stock`, { set: 7 })).statusCode).toBe(200);
  const changed = await get('/api/products', { 'if-none-match': tag });
  expect([changed.statusCode, changed.json()[0].stock]).toEqual([200, 7]);
  expect(changed.headers.etag).not.toBe(tag);
});

test('바뀐 게 없어도 로그인이 끝났으면 거절한다', async () => {
  const tag = (await get('/api/products')).headers.etag as string;
  const res = await t.app.inject({ url: '/api/products', headers: { authorization: 'Bearer gone', 'if-none-match': tag } });
  expect(res.statusCode).toBe(401);
});

test('긴 답은 줄여서 보낸다. 짧은 답과 줄인 것을 못 푸는 곳에는 그대로 보낸다', async () => {
  for (let i = 0; i < 20; i++) await s.add(`상품 ${i}`, i);
  const plain = await get('/api/products');
  const small = await get('/api/products', { 'accept-encoding': 'gzip, deflate' });
  expect(plain.headers['content-encoding']).toBeUndefined();
  expect(small.headers['content-encoding']).toBe('gzip');
  expect(small.rawPayload.length).toBeLessThan(plain.rawPayload.length / 3);
  expect(JSON.parse(gunzipSync(small.rawPayload).toString())).toEqual(plain.json());
  expect((await get('/health', { 'accept-encoding': 'gzip' })).headers['content-encoding']).toBeUndefined();
});
