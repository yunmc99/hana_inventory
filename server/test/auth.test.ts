import { createServer, type Socket } from 'node:net';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { changeStore, createStore } from '../src/auth/account';
import { SmtpMailer } from '../src/mail';
import { STORE, testApp, testDb, type TestApp } from './helpers';

const DAY = 86_400_000;
const MINUTE = 60_000;

let t: TestApp;
beforeAll(async () => void (t = await testApp()));
afterAll(() => t.close());
beforeEach(async () => {
  t.mailer.sent.length = 0;
  await t.db.query('update store set failed = 0, locked_until = null');
  await t.db.query('delete from reset_token');
});

const login = (password = STORE.password, email = STORE.email) => t.as(null).post('/api/login', { email, password });
const signIn = async (password?: string) => {
  const res = await login(password);
  expect(res.statusCode).toBe(200);
  return t.as(res.json().token);
};
const wrong = async (times: number) => {
  let last;
  for (let i = 0; i < times; i++) last = await login('wrong-one');
  return last!;
};

test('맞으면 토큰을 주고 90일 뒤에는 401', async () => {
  const phone = await signIn();
  expect((await phone.get('/api/settings')).statusCode).toBe(200);
  t.clock.add(90 * DAY - MINUTE);
  expect((await phone.get('/api/settings')).statusCode).toBe(200);
  t.clock.add(2 * MINUTE);
  const late = await phone.get('/api/settings');
  expect(late.statusCode).toBe(401);
  expect(late.json().code).toBe('login');
});

test('로그인하지 않으면 401 login', async () => {
  for (const token of [null, 'nope']) {
    const res = await t.as(token).get('/api/settings');
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ code: 'login', message: '다시 로그인해 주세요.' });
  }
});

test('이메일은 대소문자와 앞뒤 공백을 안 가린다', async () => {
  expect((await login(STORE.password, ' Shop@Store.example ')).statusCode).toBe(200);
});

test('4번 틀리면 1번 더 틀리면 잠긴다고 알린다', async () => {
  const res = await wrong(4);
  expect(res.statusCode).toBe(401);
  expect(res.json()).toEqual({ code: 'wrong', message: '이메일이나 비밀번호가 달라요. 1번 더 틀리면 10분 동안 잠겨요.' });
});

test('이메일이 틀려도 똑같이 센다', async () => {
  const res = await login(STORE.password, 'other@store.example');
  expect(res.json().message).toBe('이메일이나 비밀번호가 달라요. 4번 더 틀리면 10분 동안 잠겨요.');
});

test('5번 틀리면 맞는 비밀번호도 10분 동안 안 된다', async () => {
  const locked = { code: 'locked', message: '5번 틀려서 잠겼어요. 10분 뒤에 다시 해 주세요.' };
  const fifth = await wrong(5);
  expect(fifth.statusCode).toBe(423);
  expect(fifth.json()).toEqual(locked);
  t.clock.add(9 * MINUTE);
  expect((await login()).json()).toEqual(locked);
  t.clock.add(2 * MINUTE);
  expect((await login()).statusCode).toBe(200);
});

test('잠금이 풀리면 다시 처음부터 센다', async () => {
  await wrong(5);
  t.clock.add(11 * MINUTE);
  expect((await wrong(1)).json().message).toContain('4번 더 틀리면');
});

test('동시에 틀려도 센 횟수를 잃지 않는다', async () => {
  const all = await Promise.all(Array.from({ length: 5 }, () => login('wrong-one')));
  expect(all.filter((r) => r.statusCode === 423)).toHaveLength(1);
});

test('맞게 로그인하면 틀린 횟수가 0으로 돌아간다', async () => {
  await wrong(4);
  await signIn();
  expect((await wrong(1)).json().message).toContain('4번 더 틀리면');
});

test('로그아웃하면 그 휴대폰만 나간다', async () => {
  const [a, b] = [await signIn(), await signIn()];
  expect((await a.post('/api/logout')).statusCode).toBe(200);
  expect((await a.get('/api/settings')).statusCode).toBe(401);
  expect((await b.get('/api/settings')).statusCode).toBe(200);
});

test('비밀번호를 바꾸면 그 휴대폰은 그대로이고 다른 휴대폰은 401', async () => {
  const [mine, lost] = [await signIn(), await signIn()];
  expect((await mine.post('/api/password', { now: 'wrong-one', next: 'mart-5678' })).json().message).toBe('지금 비밀번호가 달라요.');
  expect((await mine.post('/api/password', { now: STORE.password, next: 'mart-5678' })).statusCode).toBe(200);
  expect((await mine.get('/api/settings')).statusCode).toBe(200);
  expect((await lost.get('/api/settings')).statusCode).toBe(401);
  expect((await login()).statusCode).toBe(401);
  expect((await mine.post('/api/password', { now: 'mart-5678', next: STORE.password })).statusCode).toBe(200);
});

test('8자보다 짧은 새 비밀번호는 거절', async () => {
  const res = await (await signIn()).post('/api/password', { now: STORE.password, next: '1234567' });
  expect(res.statusCode).toBe(400);
  expect(res.json().message).toBe('새 비밀번호는 8자 이상이어야 해요.');
});

const forgot = (email = STORE.email) => t.as(null).post('/api/password/forgot', { email });
const linkToken = () => new URL(/https:\S+/.exec(t.mailer.sent.at(-1)!.text)![0]).searchParams.get('token')!;
const submit = (token: string, password: string, again = password) =>
  t.app.inject({
    method: 'POST',
    url: '/reset',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    payload: new URLSearchParams({ token, password, again }).toString(),
  });

test('비밀번호 찾기는 없는 이메일에도 같은 답을 주고 메일은 안 보낸다', async () => {
  const other = await forgot('other@store.example');
  expect(t.mailer.sent).toHaveLength(0);
  const mine = await forgot();
  expect(mine.statusCode).toBe(200);
  expect(other.json()).toEqual(mine.json());
  expect(t.mailer.sent).toHaveLength(1);
  expect(t.mailer.sent[0]!.to).toBe(STORE.email);
  expect(t.mailer.sent[0]!.text).toContain('https://hana.example/reset?token=');
});

test('1분 안에 여러 번 눌러도 메일은 한 통', async () => {
  await forgot();
  await forgot();
  expect(t.mailer.sent).toHaveLength(1);
  t.clock.add(2 * MINUTE);
  await forgot();
  expect(t.mailer.sent).toHaveLength(2);
});

test('메일을 못 보내면 그렇다고 말하고, 바로 다시 할 수 있다', async () => {
  t.mailer.failNext();
  const res = await forgot();
  expect(res.statusCode).toBe(502);
  expect(res.json().message).toBe('이메일을 못 보냈어요. 잠시 뒤에 다시 해 주세요.');
  await forgot();
  expect(t.mailer.sent).toHaveLength(1);
});

test('링크는 30분 동안 한 번만 되고, 쓰면 모든 휴대폰이 로그아웃된다', async () => {
  const phone = await signIn();
  await forgot();
  const token = linkToken();
  const page = await t.app.inject({ url: `/reset?token=${token}` });
  expect(page.headers['content-type']).toContain('text/html');
  expect(page.headers['referrer-policy']).toBe('no-referrer');
  expect(page.body).toContain('새 비밀번호');

  expect((await submit(token, 'mart-9999', 'mart-0000')).body).toContain('새 비밀번호 두 개가 서로 달라요.');
  expect((await submit(token, 'short')).body).toContain('새 비밀번호는 8자 이상이어야 해요.');
  expect((await submit(token, 'mart-9999')).body).toContain('비밀번호를 바꿨어요');
  expect((await phone.get('/api/settings')).statusCode).toBe(401);
  expect((await login('mart-9999')).statusCode).toBe(200);

  const again = await submit(token, STORE.password);
  expect(again.statusCode).toBe(400);
  expect(again.body).toContain('링크가 끝났거나 이미 썼어요.');

  t.clock.add(2 * MINUTE);
  await forgot();
  const late = linkToken();
  t.clock.add(31 * MINUTE);
  expect((await submit(late, STORE.password)).statusCode).toBe(400);

  await forgot();
  expect((await submit(linkToken(), STORE.password)).statusCode).toBe(200);
});

test('잠긴 동안에도 링크로 비밀번호를 바꾸면 바로 들어간다', async () => {
  await wrong(5);
  await forgot();
  await submit(linkToken(), STORE.password);
  expect((await login()).statusCode).toBe(200);
});

test('링크 화면은 주소에 적힌 글자를 그대로 넣지 않는다', async () => {
  const page = await t.app.inject({ url: `/reset?token=${encodeURIComponent('"><script>alert(1)</script>')}` });
  expect(page.body).not.toContain('<script>alert');
});

test('토큰과 비밀번호 원문은 데이터베이스에 없다', async () => {
  const token: string = (await login()).json().token;
  await forgot();
  const link = linkToken();
  let all = '';
  for (const table of ['store', 'session', 'reset_token', 'request_log']) {
    all += JSON.stringify((await t.db.query(`select * from ${table}`)).rows);
  }
  for (const secret of [token, link, STORE.password]) expect(all).not.toContain(secret);
});

test('설정을 읽고 고친다', async () => {
  const phone = await signIn();
  const before = (await phone.get('/api/settings')).json();
  expect(before).toEqual({
    name: '하나마트',
    email: STORE.email,
    greeting: '안녕하세요, 하나마트입니다.\n아래 상품 발주 부탁드립니다.',
    closing: '배송 날짜를 답장으로 알려 주세요.\n감사합니다.',
  });
  expect((await phone.put('/api/settings', { ...before, email: 'shop@store' })).json().message).toBe('이메일 주소를 다시 봐 주세요.');
  expect((await phone.put('/api/settings', { ...before, name: ' ' })).json().message).toBe('매장 이름을 적어 주세요.');
  expect((await phone.put('/api/settings', { ...before, closing: '감사합니다.' })).statusCode).toBe(200);
  expect((await phone.get('/api/settings')).json().closing).toBe('감사합니다.');
});

test('로그인 이메일을 바꾸려면 지금 비밀번호가 있어야 하고, 옛 주소로 간 링크는 끝난다', async () => {
  const phone = await signIn();
  const before = (await phone.get('/api/settings')).json();
  const moved = { ...before, email: 'finder@store.example' };
  await forgot();
  const link = linkToken();
  expect((await phone.put('/api/settings', moved)).json().message).toBe('로그인 이메일을 바꾸려면 지금 비밀번호를 적어 주세요.');
  expect((await phone.put('/api/settings', { ...moved, password: 'wrong-one' })).json().message).toBe('지금 비밀번호가 달라요.');
  expect((await phone.get('/api/settings')).json()).toEqual(before);

  expect((await phone.put('/api/settings', { ...moved, password: STORE.password })).statusCode).toBe(200);
  expect((await login(STORE.password, 'finder@store.example')).statusCode).toBe(200);
  expect((await submit(link, 'mart-9999')).statusCode).toBe(400);
  expect((await phone.put('/api/settings', { ...before, password: STORE.password })).statusCode).toBe(200);
});

test('비밀번호를 바꾸면 그 전에 받은 링크는 모두 끝난다', async () => {
  await forgot();
  const first = linkToken();
  t.clock.add(2 * MINUTE);
  await forgot();
  const second = linkToken();
  await submit(second, 'mart-9999');
  expect((await submit(first, 'mart-0000')).statusCode).toBe(400);

  t.clock.add(2 * MINUTE);
  await forgot();
  const third = linkToken();
  const phone = await signIn('mart-9999');
  expect((await phone.post('/api/password', { now: 'mart-9999', next: STORE.password })).statusCode).toBe(200);
  expect((await submit(third, 'mart-0000')).statusCode).toBe(400);
});

test('메일 서버가 답이 없어도 그동안 다른 휴대폰은 로그인된다', async () => {
  const send = t.mailer.send;
  let answer = () => {};
  t.mailer.send = async (m) => {
    await new Promise<void>((done) => (answer = done));
    return send.call(t.mailer, m);
  };
  const waiting = forgot();
  try {
    await expect.poll(async () => (await t.db.query('select 1 from reset_token')).rowCount, { timeout: 1500 }).toBe(1);
    const quick = await Promise.race([login(), new Promise<null>((done) => setTimeout(done, 1500, null))]);
    expect(quick?.statusCode).toBe(200);
  } finally {
    t.mailer.send = send;
    answer();
    await waiting;
  }
});

test('메일 서버가 받기만 하고 말이 없으면 앱이 포기하기 전에 못 보냈다고 한다', async () => {
  const open = new Set<Socket>();
  const silent = createServer((socket) => void open.add(socket)).listen(0, '127.0.0.1');
  await new Promise((done) => silent.once('listening', done));
  const { port } = silent.address() as { port: number };
  const mailer = new SmtpMailer(`smtp://127.0.0.1:${port}`, 'mail@store.example', 300);
  const started = Date.now();
  await expect(mailer.send({ to: STORE.email, replyTo: STORE.email, fromName: '하나마트', subject: '가', text: '나' })).rejects.toThrow();
  expect(Date.now() - started).toBeLessThan(2000);
  for (const socket of open) socket.destroy();
  silent.close();
});

test('로그인하지 않고는 파일을 올려 보낼 수 없다', async () => {
  const body = new Response(Object.entries({ email: STORE.email, password: STORE.password }).reduce((form, [k, v]) => (form.append(k, v), form), new FormData()));
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/login',
    headers: { 'x-request-id': crypto.randomUUID(), 'content-type': body.headers.get('content-type')! },
    payload: Buffer.from(await body.arrayBuffer()),
  });
  expect(res.statusCode).toBe(415);
});

test('서버에서 로그인 이메일과 비밀번호를 다시 정하면 그것으로만 들어간다', async () => {
  const { db, drop } = await testDb();
  try {
    await expect(createStore(db, { ...STORE, email: 'shop@store' })).rejects.toThrow('이메일 주소를 다시 봐 주세요.');
    await createStore(db, STORE);
    await db.query(`insert into session (token_hash, created_at, expires_at) values ('a', now(), now())`);
    await expect(changeStore(db, { email: 'shop@store', password: 'mart-9999' })).rejects.toThrow('이메일 주소를 다시 봐 주세요.');
    await expect(changeStore(db, { email: '', password: 'short' })).rejects.toThrow('8자 이상');
    await changeStore(db, { email: ' Owner@Store.example ', password: 'mart-9999' });
    const { rows } = await db.query('select email, (select count(*)::int from session) as phones from store');
    expect(rows).toEqual([{ email: 'owner@store.example', phones: 0 }]);
    await changeStore(db, { email: '', password: 'mart-0000' });
    expect((await db.query('select email from store')).rows).toEqual([{ email: 'owner@store.example' }]);
  } finally {
    await drop();
  }
});
