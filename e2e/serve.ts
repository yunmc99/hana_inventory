import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { buildApp } from '../server/src/app';
import { type InvoiceReader, invoiceReader } from '../server/src/invoices/reader';
import { createStore } from '../server/src/auth/account';
import { tokenHash } from '../server/src/auth/session';
import { connect, type Db } from '../server/src/db';
import { MemoryMailer } from '../server/src/mail';
import { migrate } from '../server/src/migrate';
import { seed, seedAlike, seedOrder, seedReceive } from './seed';
import { STORE, TOKEN } from './store';

/**
 * Hands every test its own server and its own database, so tests can run side by side and never see each other's changes.
 * GET /new?more= answers with the address of a fresh one. With its address, GET /mails tells what went out, /fail and /doubt break the next email, and /done throws it away.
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
await first.query(`insert into session (token_hash, created_at, expires_at) values ($1, now(), now() + interval '90 days')`, [tokenHash(TOKEN)]);
await seed(first);
await first.end();

/**
 * Starting a reader takes longer than reading a PDF, so all servers share two of them: photos keep every processor busy for
 * seconds, and nobody with a PDF should have to wait in line behind one.
 */
const readers = { photos: invoiceReader(), pdfs: invoiceReader() };
function sharedReader(): InvoiceReader {
  let leave = (_: Error) => {};
  const left = new Promise<never>((_, reject) => (leave = reject));
  left.catch(() => {});
  return {
    atOnce: 1,
    photo: (...page) => Promise.race([readers.photos.photo(...page), left]),
    pdfPage: (...page) => Promise.race([readers.pdfs.pdfPage(...page), left]),
    close: async () => leave(new Error('This server is closing.')),
  };
}

const running = new Map<string, { app: FastifyInstance; mailer: MemoryMailer; close: () => Promise<void> }>();
const MORE: Record<string, (db: Db) => Promise<void>> = { alike: seedAlike, order: seedOrder, receive: seedReceive };
let made = 0;

async function open(more: string | null) {
  const name = `${template}_${++made}`;
  await admin.query(`create database ${name} template ${template}`);
  const db = connect(urlOf(name));
  await MORE[more ?? '']?.(db);
  const mailer = new MemoryMailer();
  const app = buildApp({ db, mailer, reader: sharedReader(), now: () => new Date(), timeZone: 'America/Denver', publicUrl: 'https://hana.example', webDir });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  running.set(url, {
    app,
    mailer,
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
  if (at.pathname === '/new') return res.end(await open(at.searchParams.get('more')));
  const url = at.searchParams.get('url')!;
  const shop = running.get(url);
  if (at.pathname === '/mails') return res.end(JSON.stringify(shop!.mailer.sent));
  if (at.pathname === '/fail') shop!.mailer.failNext();
  if (at.pathname === '/doubt') shop!.mailer.doubtNext();
  if (at.pathname === '/done') {
    await shop?.close();
    running.delete(url);
  }
  res.end('ok');
});
control.listen(Number(process.env.E2E_PORT ?? 4600), '127.0.0.1');

async function stop() {
  control.close();
  for (const { close } of running.values()) await close().catch(() => {});
  await Promise.all([readers.photos.close(), readers.pdfs.close()]);
  await admin.query(`drop database ${template} with (force)`);
  process.exit(0);
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
