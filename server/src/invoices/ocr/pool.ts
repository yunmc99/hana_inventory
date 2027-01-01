import { type ChildProcess, fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { PageRead } from './read';
import type { Job } from './worker';

/** A page that could not be read. Another try, or another photo, may go better. */
export class ReadError extends Error {}

export interface PageReader {
  /** How many pages it reads at the same time. More than that wait in line. */
  atOnce: number;
  photo(photo: Buffer): Promise<PageRead>;
  /** Pages count from 1. */
  pdfPage(pdf: Buffer, page: number): Promise<PageRead>;
  close(): Promise<void>;
}

/**
 * Reading takes up to a minute on a small server and more than a gigabyte, so another process does it, one page at a time.
 * It goes away when it has had nothing to do for a while, and a page that breaks it does not break the server.
 */
export function pageReader({ idle = 60_000, timeout = 180_000 } = {}): PageReader & { pid(): number | null } {
  let child: ChildProcess | null = null;
  let last: Promise<unknown> = Promise.resolve();
  let resting: NodeJS.Timeout | undefined;

  function start(): ChildProcess {
    const started = fork(fileURLToPath(new URL('./worker.ts', import.meta.url)), {
      execArgv: ['--import', import.meta.resolve('tsx')],
      serialization: 'advanced',
      // What the server was started with, such as the database's password, is none of its business.
      env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
    });
    started.on('exit', () => {
      if (child === started) child = null;
    });
    return started;
  }

  async function run(job: Job): Promise<PageRead> {
    clearTimeout(resting);
    const worker = (child ??= start());
    let done = () => {};
    try {
      return await new Promise<PageRead>((resolve, reject) => {
        const answer = (m: { page: PageRead } | { error: string }) => ('page' in m ? resolve({ ...m.page, image: Buffer.from(m.page.image) }) : reject(new ReadError(m.error)));
        const gone = () => reject(new ReadError('The reading process stopped.'));
        const late = setTimeout(() => {
          worker.kill('SIGKILL');
          reject(new ReadError('Reading took too long.'));
        }, timeout);
        done = () => {
          clearTimeout(late);
          worker.off('message', answer).off('exit', gone).off('error', gone);
        };
        worker.on('message', answer).on('exit', gone).on('error', gone);
        worker.send(job, (error) => error && gone());
      });
    } finally {
      done();
      resting = setTimeout(() => child?.kill(), idle);
      resting.unref();
    }
  }

  const queue = (job: Job) => {
    const mine = last.then(() => run(job));
    last = mine.catch(() => {});
    return mine;
  };

  return {
    atOnce: 1,
    photo: (photo) => queue({ photo }),
    pdfPage: (pdf, page) => queue({ pdf, page }),
    pid: () => child?.pid ?? null,
    async close() {
      clearTimeout(resting);
      const closing = child;
      if (!closing) return;
      const exited = new Promise((resolve) => closing.once('exit', resolve));
      closing.kill();
      await exited;
    },
  };
}
