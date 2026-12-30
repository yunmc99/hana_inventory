import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { type Db, inTx, type Tx } from './db';
import { AppError } from './errors';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The one way to add a route that changes data. The whole handler runs in a transaction, and a
 * request id that already succeeded gets its first answer back without running again.
 * `done` runs once the change is in the database, and again when the request is repeated.
 */
export function write<S extends z.ZodType>(
  app: FastifyInstance,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  schema: S,
  fn: (tx: Tx, input: z.output<S>, req: FastifyRequest) => Promise<unknown>,
  { done, ...config }: { open?: boolean; done?: (body: never, req: FastifyRequest) => void | Promise<void> } = {},
) {
  app.route({
    method,
    url,
    config,
    handler: async (req) => {
      const id = requestId(req);
      const input = schema.parse(req.body ?? {});
      const answer = await inTx(app.db, async (tx) => {
        await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [id]);
        const seen = await tx.query('select body from request_log where id = $1', [id]);
        if (seen.rows[0]) return seen.rows[0].body;
        const body = (await fn(tx, input, req)) ?? { ok: true };
        await tx.query('insert into request_log (id, body, created_at) values ($1, $2, $3)', [id, JSON.stringify(body), app.now()]);
        return body;
      });
      await done?.(answer as never, req);
      return answer;
    },
  });
}

export function requestId(req: FastifyRequest): string {
  const id = req.headers['x-request-id'];
  if (typeof id !== 'string' || !UUID.test(id)) throw new AppError('no_request_id', '앱을 새로 고친 뒤에 다시 해 주세요.');
  return id.toLowerCase();
}

export async function clearOldRequests(db: Db, now: Date) {
  await db.query(`delete from request_log where created_at < $1::timestamptz - interval '30 days'`, [now]);
}
