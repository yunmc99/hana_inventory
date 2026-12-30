import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError } from './errors';

const Id = z.uuid();

/** The :id of the address. Anything that is not an id cannot exist, so it is a 404. */
export function idParam(req: FastifyRequest, message = '없는 상품이에요.'): string {
  const id = Id.safeParse((req.params as { id?: string }).id);
  if (!id.success) throw new AppError('not_found', message, 404);
  return id.data;
}
