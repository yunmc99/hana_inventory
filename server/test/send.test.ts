import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import type { CartData } from '@hana/core';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { inTx } from '../src/db';
import { putLine } from '../src/orders/cart';
import { STORE, testApp, type TestApp } from './helpers';
import { shop } from './shop';

const MINUTE = 60_000;
let t: TestApp;
let s: ReturnType<typeof shop>;
let gana: string;
let chips: string;
let chipsItem: string;
beforeAll(async () => {
  t = await testApp();
  s = shop(t);
});
beforeEach(async () => {
  await t.db.query('truncate product, supplier cascade');
  t.mailer.sent.length = 0;
  gana = await s.supplier('가나상사', { email: 'order@gana.example' });
  chips = await s.add('새우칩', 1, { size: '75g' });
  chipsItem = await s.sells(chips, '가나상사', 220_000, { code: 'NS2140', name: '새우깡', nameEn: 'SHRIMP CRACKER', size: '20/75G' });
  await t.put(`/api/cart/${chips}`, { supplierItemId: chipsItem, qty: 2, unit: 'box' });
});
afterAll(() => t.close());

const send = (more: object = {}, requestId?: string) => t.post('/api/orders', { supplierId: gana, via: 'email', ...more }, requestId);
const cart = async (): Promise<CartData> => (await t.get('/api/cart')).json();
const orders = async () => (await cart()).orders.map((o) => [o.supplier, o.state]);
const inCart = async () => (await cart()).suppliers.flatMap((c) => c.lines.map((l) => l.name));

test('보내기 전에 받는 사람, 인사말, 상품 줄을 본다', async () => {
  const res = await t.get(`/api/orders/preview/${gana}`);
  expect(res.json()).toEqual({
    supplier: '가나상사',
    to: 'order@gana.example',
    shop: '하나마트',
    lang: 'ko',
    date: '2026-12-29',
    greeting: expect.stringContaining('하나마트입니다'),
    closing: expect.stringContaining('감사합니다'),
    lines: [{ supplierItemId: chipsItem, code: 'NS2140', name: '새우깡', size: '20/75G', qty: 2, unit: 'box' }],
  });
  await t.db.query(`update supplier set email_lang = 'en'`);
  expect((await t.get(`/api/orders/preview/${gana}`)).json()).toMatchObject({ lang: 'en', greeting: expect.stringContaining('Hello, this is'), lines: [{ name: 'SHRIMP CRACKER' }] });
  await send();
  expect(t.mailer.sent[0]!.text).toMatch(/^Hello, this is[^]*1\. NS2140  SHRIMP CRACKER  20\/75G  2 boxes/);
});

test('보내면 sent가 되고 담은 줄이 비고, replyTo는 매장 이메일이고 가격은 없다', async () => {
  const other = await s.add('감자칩', 2);
  await t.put(`/api/cart/${other}`, { supplierItemId: await s.sells(other, '다라유통', 180_000), qty: 1, unit: 'box' });
  const res = await send();
  expect(res.json()).toEqual({ orderId: expect.any(String), state: 'sent' });
  expect(t.mailer.sent).toHaveLength(1);
  expect(t.mailer.sent[0]).toMatchObject({ to: 'order@gana.example', replyTo: STORE.email, fromName: '하나마트', subject: '하나마트 발주서 12월 29일' });
  expect(t.mailer.sent[0]!.text).toContain('1. NS2140  새우깡  20/75G  2박스');
  expect(t.mailer.sent[0]!.text).not.toMatch(/\$|22/);
  expect(await inCart()).toEqual(['감자칩']);
  expect(await s.low()).toEqual(['감자칩']);
  expect(await s.coming()).toEqual(['새우칩 2/2']);
  expect(await orders()).toEqual([['가나상사', 'sent']]);
  expect(await t.one('select code, name, size, per_box, est_price from order_line')).toEqual({ code: 'NS2140', name: '새우깡', size: '20/75G', per_box: 20, est_price: 220_000 });
});

test('고친 인사말로 가고, 상품 줄은 늘 담은 그대로다', async () => {
  await send({ greeting: '급해요!', closing: '빨리 부탁드려요' });
  expect(t.mailer.sent[0]!.text).toBe('급해요!\n\n1. NS2140  새우깡  20/75G  2박스\n\n빨리 부탁드려요');
  expect((await send({ text: '아무 말' })).statusCode).toBe(400);
});

test('메일이 실패하면 failed로 남고 담은 줄은 그대로이고 상품은 아직 부족에 있다. 다시 보내면 오는 중으로 간다', async () => {
  t.mailer.failNext();
  const { state, message } = (await send()).json();
  expect([state, message]).toEqual(['failed', '메일 서버가 받지 않았어요.']);
  expect(await inCart()).toEqual(['새우칩']);
  expect(await s.low()).toEqual(['새우칩']);
  expect(await orders()).toEqual([['가나상사', 'failed']]);
  expect((await send()).json().state).toBe('sent');
  expect(await inCart()).toEqual([]);
  expect(await s.low()).toEqual([]);
  expect(t.mailer.sent).toHaveLength(1);
});

test('안 간 발주서는 저장된 그대로 다시 나가지 않는다. 늘 지금 담은 것으로 새로 보낸다', async () => {
  t.mailer.failNext();
  const { orderId } = (await send()).json();
  // Ordered on the phone from another company meanwhile, so the old email would order it twice.
  await send({ via: 'phone', supplierId: await s.supplier('다라유통'), lines: [{ productId: chips, qty: 1, unit: 'box' }] });
  expect((await t.post(`/api/orders/${orderId}/retry`)).statusCode).toBe(404);
  expect((await send()).json().message).toBe('이 거래처에 담은 상품이 없어요.');
  expect(t.mailer.sent).toHaveLength(0);
  expect(await s.coming()).toEqual(['새우칩 1/1']);
});

test('안 간 발주서에는 그 발주서에 적힌 상품이 나온다. 그 뒤에 담은 것이 아니라', async () => {
  t.mailer.failNext();
  await send();
  await t.put(`/api/cart/${chips}`, { supplierItemId: chipsItem, qty: 5, unit: 'box' });
  expect((await cart()).orders).toMatchObject([{ state: 'failed', lines: [{ productId: chips, name: '새우칩', size: '75g', art: 'bag', photoId: null, qty: 2, unit: 'box' }] }]);
});

test('메일이 안 가서 다른 방법으로 시켰으면, 지금 시킨 것으로 남는다', async () => {
  t.mailer.failNext();
  const { orderId } = (await send()).json();
  t.clock.add(10 * MINUTE);
  expect((await t.post(`/api/orders/${orderId}/sent`)).json()).toEqual({ orderId, state: 'sent' });
  expect(await t.one('select via, mail_to, sent_at from purchase_order')).toEqual({ via: 'copy', mail_to: null, sent_at: new Date(t.clock.at) });
  expect(await s.coming()).toEqual(['새우칩 2/2']);
});

test('보내는 동안 다른 휴대폰이 같은 상품을 다른 회사로 담아도, 보낸 뒤에는 발주서에 안 남는다', async () => {
  const other = await s.sells(chips, '다라유통', 200_000);
  let picked: Promise<void> | undefined;
  vi.spyOn(t.mailer, 'send').mockImplementationOnce(async () => {
    await new Promise<void>((ready) => {
      picked = inTx(t.db, async (tx) => {
        await putLine(tx, chips, { supplierItemId: other, qty: 1, unit: 'box' }, new Date(t.clock.at));
        ready();
        await wait(150);
      });
    });
    return { id: 'sent' };
  });
  expect((await send()).json().state).toBe('sent');
  await picked;
  expect(await inCart()).toEqual([]);
});

test('실패한 뒤에 새로 보내면 실패한 것은 사라진다', async () => {
  t.mailer.failNext();
  await send();
  await t.put(`/api/cart/${chips}`, { supplierItemId: chipsItem, qty: 3, unit: 'box' });
  await send();
  expect(await orders()).toEqual([['가나상사', 'sent']]);
  expect(await s.coming()).toEqual(['새우칩 3/3']);
});

test('같은 x-request-id로 두 번 → 메일 한 통', async () => {
  const id = randomUUID();
  const both = await Promise.all([send({}, id), send({}, id)]);
  const again = await send({}, id);
  expect(new Set([...both, again].map((r) => r.json().orderId)).size).toBe(1);
  expect(again.json().state).toBe('sent');
  expect(t.mailer.sent).toHaveLength(1);
});

test('두 휴대폰이 같은 거래처에 동시에 보내도 메일은 한 통', async () => {
  const codes = (await Promise.all([send(), send(), send()])).map((r) => r.statusCode).sort();
  expect(codes).toEqual([200, 409, 409]);
  expect(t.mailer.sent).toHaveLength(1);
});

test('본 것과 담은 것이 다르면 보내지 않는다', async () => {
  const lines = [{ supplierItemId: chipsItem, qty: 2, unit: 'box' }];
  await t.put(`/api/cart/${chips}`, { supplierItemId: chipsItem, qty: 5, unit: 'box' });
  const res = await send({ lines });
  expect([res.statusCode, res.json().message]).toEqual([409, '그 사이 담은 상품이 바뀌었어요. 다시 확인해 주세요.']);
  expect(t.mailer.sent).toHaveLength(0);
  expect((await send({ lines: [{ ...lines[0], qty: 5 }] })).json().state).toBe('sent');
});

test('보내는 중에 서버가 죽은 발주는 2분 뒤에 "보냈는지 확인"으로 나오고 저절로 다시 보내지 않는다', async () => {
  t.mailer.failNext();
  await send();
  await t.db.query(`update purchase_order set state = 'sending'`);
  expect(await orders()).toEqual([['가나상사', 'sending']]);
  expect((await send()).json().message).toBe('다른 휴대폰에서 지금 보내고 있어요.');
  t.clock.add(3 * MINUTE);
  expect(await orders()).toEqual([['가나상사', 'unsure']]);
  expect((await send()).json().message).toBe('지난번 발주가 갔는지 먼저 확인해 주세요.');
  expect(t.mailer.sent).toHaveLength(0);
  expect(await s.low()).toEqual(['새우칩']);
});

test('갔는지 모르는 메일은 갔으면 보낸 때로 정하고, 안 갔으면 지우고 새로 보낸다', async () => {
  const at = new Date(t.clock.at);
  t.mailer.doubtNext();
  const first = (await send()).json();
  expect([first.state, first.message]).toEqual(['unsure', '메일이 갔는지 확인하지 못했어요.']);
  t.clock.add(10 * MINUTE);
  expect((await t.post(`/api/orders/${first.orderId}/sent`)).json()).toEqual({ orderId: first.orderId, state: 'sent' });
  expect(await t.one('select via, sent_at from purchase_order')).toEqual({ via: 'email', sent_at: at });
  expect(await s.coming()).toEqual(['새우칩 2/2']);
  expect(await inCart()).toEqual([]);

  await t.db.query('delete from purchase_order');
  await t.put(`/api/cart/${chips}`, { supplierItemId: chipsItem, qty: 2, unit: 'box' });
  t.mailer.doubtNext();
  const { orderId } = (await send()).json();
  expect((await t.del(`/api/orders/${orderId}`)).statusCode).toBe(200);
  expect((await send()).json().state).toBe('sent');
  expect(t.mailer.sent).toHaveLength(1);
});

test('못 보낸 발주는 버릴 수 있고 보낸 발주는 못 버린다', async () => {
  t.mailer.failNext();
  const { orderId } = (await send()).json();
  expect((await t.del(`/api/orders/${orderId}`)).statusCode).toBe(200);
  expect(await orders()).toEqual([]);
  expect(await inCart()).toEqual(['새우칩']);
  const sent = (await send()).json().orderId;
  expect((await t.del(`/api/orders/${sent}`)).statusCode).toBe(409);
});

test('이메일이 없는 거래처에 email로 보내면 400 "이메일이 없는 거래처예요."', async () => {
  await t.db.query('update supplier set email = null');
  const res = await send();
  expect([res.statusCode, res.json().message]).toEqual([400, '이메일이 없는 거래처예요.']);
  expect(await orders()).toEqual([]);
});

test('담은 것이 없으면 보내지 않는다', async () => {
  await t.put(`/api/cart/${chips}`, { supplierItemId: chipsItem, qty: 0, unit: 'box' });
  expect((await send()).json().message).toBe('이 거래처에 담은 상품이 없어요.');
  expect((await t.get(`/api/orders/preview/${gana}`)).statusCode).toBe(404);
});

test('copy는 메일 없이 sent가 되고 내용이 남는다', async () => {
  await t.db.query('update supplier set email = null');
  expect((await send({ via: 'copy', greeting: '새우깡 부탁해요' })).json().state).toBe('sent');
  expect(t.mailer.sent).toHaveLength(0);
  expect(await inCart()).toEqual([]);
  expect(await s.coming()).toEqual(['새우칩 2/2']);
  expect(await t.one('select via, body from purchase_order')).toEqual({ via: 'copy', body: expect.stringMatching(/^새우깡 부탁해요\n\n1\. NS2140/) });
});

test('phone은 상품 하나를 적고, 처음 사는 거래처면 다음부터 "가격 모름"으로 나온다', async () => {
  const dara = await s.supplier('다라유통');
  const res = await t.post('/api/orders', { supplierId: dara, via: 'phone', lines: [{ productId: chips, qty: 3, unit: 'box' }] });
  expect(res.json().state, res.body).toBe('sent');
  expect(t.mailer.sent).toHaveLength(0);
  expect(await s.low()).toEqual([]);
  expect(await s.coming()).toEqual(['새우칩 3/3']);
  // It is on its way, so the draft for the other company is gone too.
  expect(await inCart()).toEqual([]);
  const { items } = (await t.get(`/api/products/${chips}`)).json();
  expect(items.map((i: { supplier: string; last: unknown }) => [i.supplier, i.last])).toEqual([['가나상사', expect.anything()], ['다라유통', null]]);

  await t.post('/api/orders', { supplierId: gana, via: 'phone', lines: [{ productId: chips, qty: 4, unit: 'each' }] });
  expect(await t.one(`select code, qty, unit, est_price from order_line where unit = 'each'`)).toEqual({ code: 'NS2140', qty: 4, unit: 'each', est_price: 11_000 });
  expect((await t.get(`/api/products/${chips}`)).json().items).toHaveLength(2);
});

test('거래 중지한 거래처에는 보내지 않는다', async () => {
  await t.db.query(`update supplier set status = 'stopped'`);
  for (const via of ['email', 'copy']) expect((await send({ via })).json().message).toBe('거래를 중지한 거래처예요.');
  const phone = await t.post('/api/orders', { supplierId: gana, via: 'phone', lines: [{ productId: chips, qty: 1, unit: 'box' }] });
  expect(phone.statusCode).toBe(409);
});
