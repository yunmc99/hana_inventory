import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { authRoutes } from './auth/routes';
import { requireSession } from './auth/session';
import type { Db } from './db';
import { AppError } from './errors';
import type { Mailer } from './mail';
import { stockRoutes } from './stock/routes';

export interface Deps {
  db: Db;
  mailer: Mailer;
  now: () => Date;
  /** Where phones reach this server, without a slash at the end. */
  publicUrl: string;
  log?: boolean;
}

declare module 'fastify' {
  interface FastifyInstance extends Pick<Deps, 'db' | 'mailer' | 'now' | 'publicUrl'> {}
}

export function buildApp(deps: Deps): FastifyInstance {
  const app = Fastify({ logger: deps.log ?? false });
  app.decorate('db', deps.db);
  app.decorate('mailer', deps.mailer);
  app.decorate('now', deps.now);
  app.decorate('publicUrl', deps.publicUrl);
  requireSession(app);

  app.setErrorHandler((error: Error & { statusCode?: number }, req, reply) => {
    if (error instanceof AppError) return reply.code(error.status).send({ code: error.code, message: error.message });
    if (error instanceof ZodError) return reply.code(400).send({ code: 'bad_input', message: korean(error) });
    if (error.statusCode && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ code: 'bad_input', message: BAD_INPUT });
    }
    req.log.error(error);
    return reply.code(500).send({ code: 'server', message: '문제가 생겼어요. 잠시 뒤에 다시 해 주세요.' });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ code: 'not_found', message: '없는 화면이에요.' }));

  app.get('/health', async () => {
    await app.db.query('select 1');
    return { ok: true };
  });
  authRoutes(app);
  stockRoutes(app);
  return app;
}

const BAD_INPUT = '입력한 내용을 다시 봐 주세요.';

/** Our own schema messages are Korean; Zod's built-in English ones are not for the screen. */
function korean(error: ZodError) {
  return error.issues.map((i) => i.message).find((m) => /[가-힣]/.test(m)) ?? BAD_INPUT;
}
