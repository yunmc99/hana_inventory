import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { authRoutes } from './auth/routes';
import { requireSession } from './auth/session';
import { categoryRoutes } from './categories/routes';
import { dashboardRoutes } from './dashboard/routes';
import type { Db } from './db';
import { AppError } from './errors';
import { fileRoutes } from './files/routes';
import { Files } from './files/store';
import type { InvoiceReader } from './invoices/reader';
import { stayAwake } from './invoices/awake';
import { invoiceReading, type Reading } from './invoices/reading';
import { invoiceRoutes } from './invoices/routes';
import type { Mailer } from './mail';
import { orderRoutes } from './orders/routes';
import { supplierRoutes } from './suppliers/routes';
import { moveRoutes } from './products/move';
import { productRoutes } from './products/routes';
import { tidyRoutes } from './products/tidy';
import { setupRoutes } from './setup/routes';
import { stockRoutes } from './stock/routes';
import { sendLess } from './unchanged';
import { undoRoutes } from './undo';
import { NOT_FOUND, webRoutes } from './web';

export interface Deps {
  db: Db;
  mailer: Mailer;
  /** Finds the words on photos and PDFs. */
  reader: InvoiceReader;
  now: () => Date;
  /** The shop's own, such as America/New_York. It decides which day it is. */
  timeZone: string;
  /** Where phones reach this server, without a slash at the end. */
  publicUrl: string;
  /** Where photos and PDFs are kept. Without it they are in the database. */
  filesDir?: string;
  /** The exported web app, when this server also serves it. */
  webDir?: string;
  /** The server gets the processor only while a request is open, as on Cloud Run. */
  onlyWhileAsked?: boolean;
  log?: boolean;
}

declare module 'fastify' {
  interface FastifyInstance extends Pick<Deps, 'db' | 'mailer' | 'reader' | 'now' | 'timeZone' | 'publicUrl'> {
    files: Files;
    reading: Reading;
  }
}

export function buildApp(deps: Deps): FastifyInstance {
  const app = Fastify({ logger: deps.log ?? false });
  app.decorate('db', deps.db);
  app.decorate('files', new Files(deps.filesDir));
  app.decorate('mailer', deps.mailer);
  app.decorate('reader', deps.reader);
  app.decorate('now', deps.now);
  app.decorate('timeZone', deps.timeZone);
  app.decorate('publicUrl', deps.publicUrl);
  const reading = invoiceReading(app);
  app.addHook('onClose', () => reading.stop());
  requireSession(app);
  sendLess(app);
  const awake = deps.onlyWhileAsked ? stayAwake(app, reading) : async () => {};
  app.decorate('reading', {
    idle: reading.idle,
    start: async (id: string) => void (await Promise.all([reading.start(id), awake()])),
    resume: async () => {
      await reading.resume();
      await awake();
    },
  });
  app.register(multipart, { attachFieldsToBody: 'keyValues', limits: { fileSize: MAX_FILE, files: 20 } });

  app.setErrorHandler((error: Error & { statusCode?: number }, req, reply) => {
    if (error instanceof AppError) return reply.code(error.status).send({ code: error.code, message: error.message });
    if (error instanceof ZodError) return reply.code(400).send({ code: 'bad_input', message: korean(error) });
    if (error.statusCode === 413) return reply.code(413).send({ code: 'too_big', message: '파일이 너무 커요. 20MB까지 돼요.' });
    if (error.statusCode && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ code: 'bad_input', message: BAD_INPUT });
    }
    req.log.error(error);
    return reply.code(500).send({ code: 'server', message: '문제가 생겼어요. 잠시 뒤에 다시 해 주세요.' });
  });
  if (deps.webDir) webRoutes(app, deps.webDir);
  else app.setNotFoundHandler((_req, reply) => reply.code(404).send(NOT_FOUND));

  app.get('/health', async () => {
    await app.db.query('select 1');
    return { ok: true };
  });
  authRoutes(app);
  categoryRoutes(app);
  productRoutes(app);
  moveRoutes(app);
  tidyRoutes(app);
  undoRoutes(app);
  setupRoutes(app);
  stockRoutes(app);
  fileRoutes(app);
  dashboardRoutes(app);
  orderRoutes(app);
  invoiceRoutes(app);
  supplierRoutes(app);
  return app;
}

const MAX_FILE = 20 * 1024 * 1024;
const BAD_INPUT = '입력한 내용을 다시 봐 주세요.';

/** Our own schema messages are Korean; Zod's built-in English ones are not for the screen. */
function korean(error: ZodError) {
  return error.issues.map((i) => i.message).find((m) => /[가-힣]/.test(m)) ?? BAD_INPUT;
}
