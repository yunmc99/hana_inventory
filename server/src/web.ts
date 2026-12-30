import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';

/** Serves the exported web app. The app reads the address itself, so every page address gets the same file. */
export function webRoutes(app: FastifyInstance, dir: string) {
  app.register(fastifyStatic, {
    root: dir,
    cacheControl: false,
    setHeaders: (reply, path) => {
      const named = /[\\/](?:_expo|assets)[\\/]/.test(path); // the export puts a hash in these names
      reply.header('cache-control', named ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  });
  app.setNotFoundHandler((req, reply) => {
    const page = req.method === 'GET' && !req.url.startsWith('/api') && !/\.\w+$/.test(req.url.split('?')[0]!);
    if (page) return reply.sendFile('index.html');
    return reply.code(404).send(NOT_FOUND);
  });
}

export const NOT_FOUND = { code: 'not_found', message: '없는 화면이에요.' };
