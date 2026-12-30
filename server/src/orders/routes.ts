import { MAX_COUNT } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { write } from '../once';
import { idParam } from '../params';
import { cartData, putLine, startCart } from './cart';
import { receiveRoutes } from './receive';
import { sendRoutes } from './send';

const Choice = z.strictObject({ supplierItemId: z.uuid(), qty: z.int().min(0).max(MAX_COUNT), unit: z.enum(['box', 'each']) });

export function orderRoutes(app: FastifyInstance) {
  app.get('/api/cart', async () => cartData(app.db, app.now(), app.timeZone));

  write(app, 'POST', '/api/cart/start', z.unknown(), (tx) => startCart(tx, app.now(), app.timeZone));

  write(app, 'PUT', '/api/cart/:id', Choice, (tx, choice, req) => putLine(tx, idParam(req), choice, app.now()));

  sendRoutes(app);
  receiveRoutes(app);
}
