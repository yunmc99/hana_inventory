import { setTimeout as wait } from 'node:timers/promises';
import type { FastifyInstance } from 'fastify';
import { newToken } from '../auth/session';
import { AppError } from '../errors';
import { NOT_FOUND } from '../web';

/** One request stays open this long. Then the next one takes over, before anything on the way gives up on it. */
const HOLD = 60_000;
/** The phone does not wait longer than this for its answer. */
const PATIENCE = 2000;

/**
 * Cloud Run gives a server the processor only while it is answering somebody. Reading takes longer than the phone that
 * sent the photos waits, so for as long as something is being read the server keeps one request to itself open.
 * The answer settles when that request is there, and the phone may have its own answer.
 */
export function stayAwake(app: FastifyInstance, { busy, idle }: { busy: () => boolean; idle: () => Promise<void> }): () => Promise<void> {
  // New at every start, so that nobody else can keep the server busy.
  const key = newToken();
  const closing = new AbortController();
  // Before the server waits for its open requests.
  app.addHook('preClose', async () => closing.abort());

  let held = 0;
  let waiting: (() => void)[] = [];
  app.get('/api/awake/:key', { config: { open: true } }, async (req) => {
    if ((req.params as { key: string }).key !== key) throw new AppError(NOT_FOUND.code, NOT_FOUND.message, 404);
    held++;
    for (const go of waiting) go();
    waiting = [];
    await atMost(HOLD, idle(), closing.signal);
    held--;
    return { ok: true };
  });

  let asking = false;
  async function ask() {
    if (asking) return;
    asking = true;
    while (busy() && !closing.signal.aborted) {
      try {
        const res = await fetch(`${app.publicUrl}/api/awake/${key}`, { signal: closing.signal });
        await res.body?.cancel();
        // During an update the address may still lead to the server before this one.
        if (!res.ok) throw new Error(`The server got ${res.status} from itself.`);
      } catch (error) {
        if (closing.signal.aborted) break;
        app.log.warn(error);
        await wait(1000);
      }
    }
    asking = false;
  }
  return () => {
    void ask();
    return atMost(PATIENCE, new Promise((go) => (held ? go() : waiting.push(go))), closing.signal);
  };
}

async function atMost(ms: number, work: Promise<void>, stop: AbortSignal) {
  const done = new AbortController();
  await Promise.race([work, wait(ms, undefined, { signal: AbortSignal.any([done.signal, stop]) }).catch(() => {})]);
  done.abort();
}
