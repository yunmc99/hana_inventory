import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { buildApp } from '../src/app';
import { fakeReader } from './fake-reader';
import type { Db } from '../src/db';
import { NoMailer } from '../src/mail';

let dir: string;
let app: FastifyInstance;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'web-'));
  await mkdir(join(dir, '_expo'));
  await writeFile(join(dir, 'index.html'), '<title>하나마트 재고</title>');
  await writeFile(join(dir, '_expo/app-1a2b.js'), 'start()');
  app = buildApp({ db: {} as Db, mailer: new NoMailer(), reader: fakeReader(), now: () => new Date(), timeZone: 'America/Denver', publicUrl: 'https://hana.example', webDir: dir });
  await app.ready();
});
afterAll(async () => {
  await app.close();
  await rm(dir, { recursive: true });
});
const get = (url: string) => app.inject({ method: 'GET', url });

test('앱의 어느 주소를 열어도 앱이 나온다', async () => {
  for (const url of ['/', '/stock', '/product/12?from=scan']) {
    const res = await get(url);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.body).toContain('하나마트 재고');
    expect(res.headers['cache-control']).toBe('no-cache');
  }
});

test('이름에 지문이 붙은 파일은 오래 저장해 두고, 없는 파일은 404다', async () => {
  const js = await get('/_expo/app-1a2b.js');
  expect(js.body).toBe('start()');
  expect(js.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  expect((await get('/_expo/gone.js')).statusCode).toBe(404);
});

test('없는 /api 주소는 앱이 아니라 로그인 안내나 404를 준다', async () => {
  const res = await get('/api/nothing');
  expect(res.headers['content-type']).toContain('application/json');
  expect(res.statusCode).toBeGreaterThanOrEqual(400);
});
