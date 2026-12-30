import type { AddressInfo } from 'node:net';
import { afterEach, expect, test } from 'vitest';
import { buildApp } from '../src/app';
import { createStore } from '../src/auth/account';
import { openSession } from '../src/auth/session';
import { MemoryMailer } from '../src/mail';
import { fakeReader, item, page } from './fake-reader';
import { STORE, testDb } from './helpers';

let end = async () => {};
afterEach(() => end());

/** A server that listens, and that counts the requests it is answering, the way Cloud Run does to decide who gets the processor. */
async function server(onlyWhileAsked: boolean) {
  const { db, drop } = await testDb();
  const reader = fakeReader();
  const deps = { db, mailer: new MemoryMailer(), reader, now: () => new Date(), timeZone: 'America/Denver', publicUrl: '', onlyWhileAsked };
  const app = buildApp(deps);
  let open = 0;
  app.addHook('onRequest', async () => void open++);
  app.addHook('onResponse', async () => void open--);
  await app.listen({ port: 0, host: '127.0.0.1' });
  const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  app.publicUrl = url;
  end = async () => {
    end = async () => {};
    await app.close();
    await drop();
  };
  await createStore(db, STORE);
  const token = await openSession(db, new Date());
  const put = async () => {
    const { rows } = await db.query<{ id: string }>(`insert into file (mime, bytes, sha256) values ('image/jpeg', 'a photo', '') returning id`);
    const res = await fetch(`${url}/api/invoices`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'x-request-id': crypto.randomUUID(), 'content-type': 'application/json' },
      body: JSON.stringify({ photoIds: [rows[0]!.id] }),
    });
    expect(res.status).toBe(200);
  };
  const state = async () => (await db.query<{ state: string }>('select state from invoice')).rows[0]!.state;
  return { app, reader, put, state, open: () => open };
}
const CHIPS = page([item('NS2140', 'SHRIMP CHIPS SPICY', 2, '22.00')]);

test('읽는 동안 자기에게 보낸 요청이 하나 열려 있고, 다 읽으면 닫힌다', async () => {
  const s = await server(true);
  const release = s.reader.hold();
  s.reader.will(CHIPS);
  await s.put();
  // The phone has its answer. From here on only the server's own request keeps the processor.
  expect(s.open()).toBe(1);
  release();
  await s.app.reading.idle();
  await expect.poll(s.open).toBe(0);
  expect(await s.state()).toBe('checking');
});

test('다른 곳에서는 자기에게 요청하지 않는다', async () => {
  const s = await server(false);
  const release = s.reader.hold();
  s.reader.will(CHIPS);
  await s.put();
  await expect.poll(s.open).toBe(0);
  release();
  await s.app.reading.idle();
});

test('자기에게 닿지 못해도 답하고 읽는다', async () => {
  const s = await server(true);
  s.app.publicUrl = 'http://127.0.0.1:1';
  s.reader.will(CHIPS);
  await s.put();
  await s.app.reading.idle();
  expect(await s.state()).toBe('checking');
});

test('읽는 중에 꺼도 열어 둔 요청을 기다리지 않는다', async () => {
  const s = await server(true);
  // Closing the real reader stops the page it is on.
  s.reader.close = async () => release();
  const release = s.reader.hold();
  s.reader.will(CHIPS);
  await s.put();
  const began = Date.now();
  await end();
  expect(Date.now() - began).toBeLessThan(3000);
});
