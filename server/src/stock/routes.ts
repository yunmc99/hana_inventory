import { MAX_COUNT } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { write } from '../once';
import { idParam } from '../params';
import { changeStock, undoStock } from './change';

const Body = z.union([
  z.strictObject({ set: z.int().min(0).max(MAX_COUNT) }),
  z.strictObject({ add: z.int().min(-MAX_COUNT).max(MAX_COUNT) }),
]);

export function stockRoutes(app: FastifyInstance) {
  write(app, 'POST', '/api/products/:id/stock', Body, async (tx, body, req) => {
    const productId = idParam(req);
    const { rows } = await tx.query<{ stock: number | null }>('select stock from product where id = $1 for update', [productId]);
    const reason = rows[0]?.stock === null ? 'first_count' : 'adjust';
    return changeStock(tx, { productId, reason, at: app.now(), ...body });
  });

  write(app, 'POST', '/api/stock/undo', z.object({ movementId: z.int() }), (tx, { movementId }) => undoStock(tx, movementId, app.now()));
}
