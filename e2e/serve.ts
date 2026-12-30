import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { buildApp } from '../server/src/app';
import { createStore } from '../server/src/auth/account';
import { connect } from '../server/src/db';
import { MemoryMailer } from '../server/src/mail';
import { migrate } from '../server/src/migrate';
import { seed, seedAlike } from './seed';
import { STORE } from './store';

/**
 * Hands every test its own server and its own database, so tests can run side by side and never see each other's changes.
 * GET /new answers with the address of a fresh one, and /new?alike with products that wait to be joined and counted; GET /done?url= throws it away.
 */
const BASE = process.env.TEST_DATABASE_URL ?? 'postgres://hana:hana@localhost:5432/postgres';
const webDir = fileURLToPath(new URL('../app/dist', import.meta.url));
const template = `e2e_${process.pid}`;
const admin = new pg.Client({ connectionString: BASE });
await admin.connect();
const urlOf = (name: string) => Object.assign(new URL(BASE), { pathname: `/${name}` }).href;

await admin.query(`create database ${template}`);
const first = connect(urlOf(template));
await migrate(first);
await createStore(first, STORE);
await seed(first);
await first.end();

const running = new Map<string, { app: FastifyInstance; close: () => Promise<void> }>();
let made = 0;

async function open(alike: boolean) {
  const name = `${template}_${++made}`;
  await admin.query(`create database ${name} template ${template}`);
  const db = connect(urlOf(name));
  if (alike) await seedAlike(db);
  const app = buildApp({ db, mailer: new MemoryMailer(), now: () => new Date(), timeZone: 'America/Denver', publicUrl: 'https://hana.example', webDir });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  running.set(url, {
    app,
    close: async () => {
      await app.close();
      await db.end();
      await admin.query(`drop database ${name} with (force)`);
    },
  });
  return url;
}

const control = createServer(async (req, res) => {
  const at = new URL(req.url!, 'http://x');
  if (at.pathname === '/new') return res.end(await open(at.searchParams.has('alike')));
  if (at.pathname === '/done') {
    const url = at.searchParams.get('url')!;
    await running.get(url)?.close();
    running.delete(url);
  }
  res.end('ok');
});
control.listen(Number(process.env.E2E_PORT ?? 4600), '127.0.0.1');

async function stop() {
  control.close();
  for (const { close } of running.values()) await close().catch(() => {});
  await admin.query(`drop database ${template} with (force)`);
  process.exit(0);
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
