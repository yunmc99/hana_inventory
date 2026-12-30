import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { z } from 'zod';
import { AppError } from '../src/errors';
import { clearOldRequests, write } from '../src/once';
import { migrate } from '../src/migrate';
import { connect, inTx } from '../src/db';
import { testApp, type TestApp, testDb } from './helpers';

let t: TestApp;
let failNext = false;
let meet = async () => {};

beforeAll(async () => {
  t = await testApp((app) => {
    write(app, 'POST', '/api/_pair', z.object({ ids: z.array(z.number()) }), async (tx, { ids }) => {
      await tx.query('update _pair set n = n + 1 where id = $1', [ids[0]]);
      await meet();
      await tx.query('update _pair set n = n + 1 where id = $1', [ids[1]]);
    });
    write(app, 'POST', '/api/_n', z.object({ n: z.number().optional() }), async (tx, input) => {
      const { rows } = await tx.query('insert into _n (n) values ($1) returning id', [input.n ?? 0]);
      if (failNext) throw new AppError('no', '지금은 안 돼요.');
      return { id: rows[0].id };
    });
  });
  await t.db.query('create table _pair (id int primary key, n int not null default 0)');
  await t.db.query('create table _n (id serial primary key, n int)');
});
beforeEach(async () => {
  failNext = false;
  await t.db.query('truncate _n');
});
afterAll(() => t.close());

const count = async () => (await t.one<{ n: number }>('select count(*)::int as n from _n')).n;

test('GET /health', async () => {
  const res = await t.get('/health');
  expect(res.statusCode).toBe(200);
  expect(res.json()).toEqual({ ok: true });
});

test('x-request-id가 없거나 UUID가 아니면 400 no_request_id', async () => {
  for (const id of [null, 'abc']) {
    const res = await t.post('/api/_n', {}, id);
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('no_request_id');
  }
  expect(await count()).toBe(0);
});

test('같은 id로 두 번 보내면 한 번만 넣고 같은 답을 준다', async () => {
  const id = randomUUID();
  const a = await t.post('/api/_n', {}, id);
  const b = await t.post('/api/_n', {}, id);
  expect(a.statusCode).toBe(200);
  expect(b.json()).toEqual(a.json());
  expect(await count()).toBe(1);
});

test('같은 id 두 개를 동시에 보내도 한 번만 넣는다', async () => {
  const id = randomUUID();
  const [a, b] = await Promise.all([t.post('/api/_n', {}, id), t.post('/api/_n', {}, id)]);
  expect(a.statusCode).toBe(200);
  expect(b.json()).toEqual(a.json());
  expect(await count()).toBe(1);
});

test('실패한 요청은 기록하지 않아서 같은 id로 다시 할 수 있다', async () => {
  const id = randomUUID();
  failNext = true;
  const a = await t.post('/api/_n', {}, id);
  expect(a.statusCode).toBe(400);
  expect(a.json()).toEqual({ code: 'no', message: '지금은 안 돼요.' });
  expect(await count()).toBe(0);
  failNext = false;
  expect((await t.post('/api/_n', {}, id)).statusCode).toBe(200);
  expect(await count()).toBe(1);
});

test('두 요청이 서로를 기다려서 데이터베이스가 하나를 멈추면, 그 요청을 처음부터 다시 한다', async () => {
  await t.db.query('truncate _pair');
  await t.db.query('insert into _pair (id) values (1), (2)');
  // Both have locked one row before either asks for the other's.
  let ready = 0;
  meet = async () => {
    ready++;
    while (ready < 2) await new Promise((done) => setTimeout(done, 5));
  };
  const answers = await Promise.all([t.post('/api/_pair', { ids: [1, 2] }), t.post('/api/_pair', { ids: [2, 1] })]);
  expect(answers.map((a) => a.statusCode)).toEqual([200, 200]);
  expect(await t.one('select min(n) as least, max(n) as most from _pair')).toEqual({ least: 2, most: 2 });
});

test('모양이 틀린 내용은 400 bad_input이고 화면에 보일 한국어가 있다', async () => {
  const res = await t.post('/api/_n', { n: 'x' });
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ code: 'bad_input', message: '입력한 내용을 다시 봐 주세요.' });
});

test('없는 주소는 404이고 속사정을 내보내지 않는다', async () => {
  const res = await t.get('/api/nothing');
  expect(res.statusCode).toBe(404);
  expect(res.json()).toEqual({ code: 'not_found', message: '없는 화면이에요.' });
});

test('migrate를 두 번 돌려도 괜찮다', async () => {
  const before = await t.one('select count(*)::int as n from schema_migration');
  await migrate(t.db);
  expect(await t.one('select count(*)::int as n from schema_migration')).toEqual(before);
});

test('30일 지난 요청 기록은 지운다', async () => {
  const [old, fresh] = [randomUUID(), randomUUID()];
  await t.db.query(
    `insert into request_log (id, body, created_at) values ($1, '{}', $3::timestamptz - interval '31 days'), ($2, '{}', $3)`,
    [old, fresh, new Date(t.clock.at)],
  );
  await clearOldRequests(t.db, new Date(t.clock.at));
  const { rows } = await t.db.query('select id from request_log where id = any($1)', [[old, fresh]]);
  expect(rows).toEqual([{ id: fresh }]);
});

test('데이터베이스가 연결을 끊어도 서버는 꺼지지 않고 다시 연결한다', async () => {
  const { db, drop } = await testDb();
  const died: unknown[] = [];
  const note = (error: unknown) => died.push(error);
  process.on('uncaughtException', note);
  await db.query('select 1');
  const busy = inTx(db, (tx) => tx.query('select pg_sleep(5)')).catch((error) => error.code);
  await new Promise((done) => setTimeout(done, 50));
  const other = connect(process.env.TEST_DATABASE_URL ?? 'postgres://hana:hana@localhost:5432/postgres');
  await other.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = $1', [db.options.connectionString!.split('/').at(-1)]);
  await other.end();
  await new Promise((done) => setTimeout(done, 100));
  process.off('uncaughtException', note);
  expect(died).toEqual([]);
  expect(await busy).toBe('57P01');
  expect((await db.query('select 1 as one')).rows).toEqual([{ one: 1 }]);
  await drop();
});
