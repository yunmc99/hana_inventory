import type { FastifyInstance } from 'fastify';
import { dashboard } from './queries';

export function dashboardRoutes(app: FastifyInstance) {
  app.get('/api/dashboard', async () => dashboard(app.db, app.now(), app.timeZone));
}
