import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { clearOldFiles } from '../src/files/clean';
import { item, page } from './fake-reader';
import { testApp, type TestApp } from './helpers';

const DAY = 86_400_000;
let dir: string;
let t: TestApp;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'hana-files-'));
  t = await testApp(undefined, { filesDir: dir });
});
afterAll(async () => {
  await t.close();
  await rm(dir, { recursive: true });
});

async function upload() {
  const jpeg = await sharp({ create: { width: 900, height: 1200, channels: 3, background: '#fff' } }).jpeg().toBuffer();
  const form = new FormData();
  form.append('photo', new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }), 'p.jpg');
  const res = await t.upload('/api/photos', form);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().photoId as string;
}
const inDb = async () => (await t.one<{ n: number }>('select count(bytes)::int as n from file')).n;

test('사진은 폴더에 들어가고 데이터베이스에는 안 들어간다. 읽을 때도 볼 때도 폴더에서 나온다', async () => {
  const photoId = await upload();
  expect(await readdir(dir)).toEqual([photoId]);
  expect((await sharp((await t.get(`/api/files/${photoId}`)).rawPayload).metadata()).width).toBe(900);

  t.reader.will(page([item('NS2140', 'SHRIMP CHIPS SPICY', 2, '22.00')]));
  const { id } = (await t.post('/api/invoices', { photoIds: [photoId] })).json();
  await t.app.reading.idle();
  const v = (await t.get(`/api/invoices/${id}`)).json();
  expect(v.state).toBe('checking');
  expect((await t.get(`/api/files/${v.pages[0].fileId}`)).body).toMatch(/^page of /);
  expect(await inDb()).toBe(0);
});

test('폴더에서 사라진 사진은 없는 파일이고, 읽던 invoice는 못 읽었다고 나온다', async () => {
  const photoId = await upload();
  await rm(join(dir, photoId));
  expect((await t.get(`/api/files/${photoId}`)).statusCode).toBe(404);
  const { id } = (await t.post('/api/invoices', { photoIds: [photoId] })).json();
  await t.app.reading.idle();
  expect((await t.get(`/api/invoices/${id}`)).json()).toMatchObject({ state: 'failed', error: '1번째 장을 못 읽었어요. 다시 읽거나 다시 찍어 주세요.' });
});

test('데이터베이스가 모르는 파일은 한 달 뒤에 폴더에서도 지운다', async () => {
  await t.db.query('truncate invoice, file cascade');
  for (const name of await readdir(dir)) await rm(join(dir, name));
  const [kept, gone, fresh] = [await upload(), crypto.randomUUID(), crypto.randomUUID()];
  const { id } = await t.one<{ id: string }>('insert into invoice (created_at) values (now()) returning id');
  await t.db.query('insert into invoice_page (invoice_id, n, original_id) values ($1, 1, $2)', [id, kept]);
  const now = new Date();
  const old = new Date(now.getTime() - 31 * DAY);
  await writeFile(join(dir, gone), 'nobody has this');
  await writeFile(join(dir, fresh), 'deleted last week');
  await utimes(join(dir, gone), old, old);
  await utimes(join(dir, kept), old, old);
  const week = new Date(now.getTime() - 7 * DAY);
  await utimes(join(dir, fresh), week, week);
  await clearOldFiles(t.db, now, dir);
  expect((await readdir(dir)).sort()).toEqual([kept, fresh].sort());

  // Somebody gave the server the address of a new, empty database.
  await t.db.query('truncate invoice, file cascade');
  await clearOldFiles(t.db, now, dir);
  expect(await readdir(dir)).toContain(kept);
});

test('전에 데이터베이스에 넣은 사진도 그대로 보인다', async () => {
  const { id } = await t.one<{ id: string }>(`insert into file (mime, bytes, sha256) values ('image/jpeg', 'from before', '') returning id`);
  expect((await t.get(`/api/files/${id}`)).body).toBe('from before');
});
