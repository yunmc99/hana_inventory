import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { buildApp, type Deps } from '../src/app';
import { createStore } from '../src/auth/account';
import { openSession } from '../src/auth/session';
import { connect, type Db } from '../src/db';
import { MemoryMailer } from '../src/mail';
import { migrate } from '../src/migrate';
import { fakeReader } from './fake-reader';

const BASE = process.env.TEST_DATABASE_URL ?? 'postgres://hana:hana@localhost:5432/postgres';

async function admin(sql: string) {
  const client = new pg.Client({ connectionString: BASE });
  await client.connect();
  await client.query(sql).finally(() => client.end());
}

/** A new, empty, migrated database. Every test file gets its own. */
export async function testDb(): Promise<{ db: Db; url: string; drop: () => Promise<void> }> {
  const name = `t_${randomUUID().replaceAll('-', '')}`;
  await admin(`create database ${name}`);
  const url = new URL(BASE);
  url.pathname = `/${name}`;
  const db = connect(url.href);
  await migrate(db);
  return {
    db,
    url: url.href,
    drop: async () => {
      await db.end();
      await admin(`drop database ${name} with (force)`);
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof testApp>>;

export const STORE = { name: '하나마트', email: 'shop@store.example', password: 'mart-1234' };

export async function testApp(extra?: (app: FastifyInstance) => void, more: Partial<Deps> = {}) {
  const { db, url, drop } = await testDb();
  const clock = { at: new Date('2026-12-29T15:00:00Z').getTime(), add: (ms: number) => void (clock.at += ms) };
  const now = () => new Date(clock.at);
  const mailer = new MemoryMailer();
  const reader = fakeReader();
  const app = buildApp({ db, mailer, reader, now, timeZone: 'America/Denver', publicUrl: 'https://hana.example', ...more });
  extra?.(app);
  await app.ready();
  await createStore(db, STORE);

  const as = (token: string | null) => {
    const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', at: string, body?: unknown, requestId?: string | null) =>
      app.inject({
        method,
        url: at,
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(requestId === null || method === 'GET' ? {} : { 'x-request-id': requestId ?? randomUUID() }),
        },
        ...(body === undefined ? {} : { payload: body as object }),
      });
    return {
      get: (at: string) => call('GET', at),
      post: (at: string, body: unknown = {}, requestId?: string | null) => call('POST', at, body, requestId),
      put: (at: string, body: unknown = {}, requestId?: string | null) => call('PUT', at, body, requestId),
      patch: (at: string, body: unknown = {}, requestId?: string | null) => call('PATCH', at, body, requestId),
      upload: async (at: string, form: FormData) => {
        const body = new Response(form);
        return app.inject({
          method: 'POST',
          url: at,
          headers: { authorization: `Bearer ${token}`, 'x-request-id': randomUUID(), 'content-type': body.headers.get('content-type')! },
          payload: Buffer.from(await body.arrayBuffer()),
        });
      },
      del: (at: string, requestId?: string | null, body?: unknown) => call('DELETE', at, body, requestId),
    };
  };

  return {
    app,
    db,
    url,
    mailer,
    reader,
    clock,
    as,
    ...as(await openSession(db, now())),
    one: async <T = Record<string, unknown>>(sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows[0] as T,
    close: async () => {
      await app.close();
      await drop();
    },
  };
}
