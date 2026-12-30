import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Db, Tx } from '../db';
import { AppError } from '../errors';

const DAYS = 90;

export const newToken = () => randomBytes(32).toString('base64url');
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function openSession(db: Db | Tx, now: Date): Promise<string> {
  const token = newToken();
  await db.query(`insert into session (token_hash, created_at, expires_at) values ($1, $2, $2::timestamptz + make_interval(days => $3))`, [
    tokenHash(token),
    now,
    DAYS,
  ]);
  return token;
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Hash of the token this request came with. Empty on the open routes. */
    session: string;
  }
  interface FastifyContextConfig {
    /** Works without signing in. */
    open?: boolean;
  }
}

/** Every /api route needs a session unless it is marked `config: { open: true }`. */
export function requireSession(app: FastifyInstance) {
  app.decorateRequest('session', '');
  app.addHook('onRequest', async (req) => {
    if (req.is404 || !req.routeOptions.url?.startsWith('/api')) return;
    if (req.routeOptions.config.open) {
      // A file is read into memory before a route sees it, so only a phone of the shop may send one.
      if (/^multipart\//i.test(req.headers['content-type'] ?? '')) throw new AppError('bad_input', '파일은 로그인한 뒤에 올려 주세요.', 415);
      return;
    }
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];
    const hash = token && tokenHash(token);
    const found = hash && (await app.db.query('select 1 from session where token_hash = $1 and expires_at > $2', [hash, app.now()])).rowCount;
    if (!found) throw new AppError('login', '다시 로그인해 주세요.', 401);
    req.session = hash;
  });
}
