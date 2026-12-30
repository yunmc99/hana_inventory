import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { FastifyInstance } from 'fastify';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** A long answer that says only what is in the database. It is not sent again while nothing has changed there. */
    long?: boolean;
  }
}

const SHORT = 2000;

/**
 * Every phone asks for the list on its screen again every 15 seconds. A database in the cloud counts every byte it
 * sends and stops for the rest of the month when it was too much, so an answer the phone already has is not read again.
 */
export function sendLess(app: FastifyInstance) {
  // A new version of the server may answer the same thing in another way.
  const version = randomUUID().slice(0, 8);
  app.addHook('preHandler', async (req, reply) => {
    if (!req.routeOptions.config.long) return;
    // Which changes can be seen now. The same text means the same data. It is read before the answer is, so a change
    // in between only means that the phone gets the list once more.
    const { rows } = await app.db.query<{ seen: string }>('select pg_current_snapshot()::text as seen');
    const tag = `"${version}-${rows[0]!.seen}"`;
    reply.headers({ etag: tag, 'cache-control': 'private, no-cache' });
    if (req.headers['if-none-match'] === tag) return reply.code(304).send();
  });
  app.addHook('onSend', async (req, reply, body) => {
    if (typeof body !== 'string' || body.length < SHORT || !/\bgzip\b/.test(`${req.headers['accept-encoding']}`)) return body;
    reply.header('content-encoding', 'gzip').header('vary', 'accept-encoding').removeHeader('content-length');
    return promisify(gzip)(body);
  });
}
