import { setTimeout as wait } from 'node:timers/promises';
import { type PageReader, ReadError } from './pool';
import type { PageRead } from './read';

interface Remote {
  /** Where the reading service is (service.ts), without a slash at the end. */
  url: string;
  /** How many computers it may run on. Each reads one page at a time. */
  atOnce: number;
  /** Says who is asking. */
  token: () => Promise<string>;
  /** Before the second try. Longer before each one after that. */
  pause?: number;
  /** For one page, with all its tries. */
  timeout?: number;
}

const TRIES = 4;

/** Has pages read by other computers, several at the same time. They cost nothing while there is nothing to read. */
export function remoteReader({ url, atOnce, token, pause = 1000, timeout = 180_000 }: Remote): PageReader {
  const closing = new AbortController();
  let free = atOnce;
  const queue: (() => void)[] = [];

  async function inTurn<T>(work: () => Promise<T>): Promise<T> {
    if (free) free--;
    else await new Promise<void>((go) => queue.push(go));
    try {
      return await work();
    } finally {
      const next = queue.shift();
      if (next) next();
      else free++;
    }
  }

  async function ask(path: string, file: Buffer): Promise<PageRead> {
    const signal = AbortSignal.any([closing.signal, AbortSignal.timeout(timeout)]);
    for (let tries = 1; ; tries++) {
      try {
        signal.throwIfAborted();
        const res = await fetch(url + path, {
          method: 'POST',
          headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/octet-stream' },
          body: new Uint8Array(file),
          signal,
        });
        if (res.ok) {
          const { image, ...read } = (await res.json()) as Omit<PageRead, 'image'> & { image: string };
          return { ...read, image: Buffer.from(image, 'base64') };
        }
        const said = (await res.text()).slice(0, 300);
        if (res.status === 422) throw new ReadError(said);
        throw new Error(`The reading service answered ${res.status}: ${said}`);
      } catch (error) {
        if (error instanceof ReadError) throw error;
        // While more computers are being started, some requests are turned away.
        if (signal.aborted || tries === TRIES) throw new ReadError(String(error));
        await wait(pause * 2 ** (tries - 1), undefined, { signal }).catch(() => {});
      }
    }
  }

  return {
    atOnce,
    photo: (photo) => inTurn(() => ask('/photo', photo)),
    pdfPage: (pdf, page) => inTurn(() => ask(`/pdf/${page}`, pdf)),
    close: async () => closing.abort(),
  };
}

/** Google gives every server on Cloud Run a proof of who it is, made out to the one who will look at it. The address answers only there. */
export async function googleToken(audience: string): Promise<string> {
  const res = await fetch(`http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(audience)}`, {
    headers: { 'metadata-flavor': 'Google' },
  });
  if (!res.ok) throw new Error(`Google gave no token: ${res.status}`);
  return res.text();
}
