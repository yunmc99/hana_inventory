import Fastify, { type FastifyInstance } from 'fastify';
import type { PageReader } from './pool';

/** Larger than any file the server takes. */
const MOST = 30 * 1024 * 1024;

/** Reads pages for the server, on a computer of its own. It keeps nothing, and knows nothing about the shop. See remote.ts for who asks. */
export function readingService(pages: Pick<PageReader, 'photo' | 'pdfPage'>, { log = false } = {}): FastifyInstance {
  const app = Fastify({ logger: log, bodyLimit: MOST });
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, async (_req: unknown, body: Buffer) => body);
  const answer = async (page: ReturnType<PageReader['photo']>) => {
    const { image, ...read } = await page;
    return { ...read, image: image.toString('base64') };
  };
  app.post<{ Body: Buffer }>('/photo', async (req) => answer(pages.photo(req.body)));
  app.post<{ Body: Buffer; Params: { page: string } }>('/pdf/:page', async (req) => answer(pages.pdfPage(req.body, Number(req.params.page))));
  // The page cannot be read. Asking again would not help, as it might after any other answer.
  app.setErrorHandler((error: Error & { statusCode?: number }, req, reply) => {
    req.log.error(error);
    return reply.code(error.statusCode ?? 422).send({ error: String(error) });
  });
  return app;
}
