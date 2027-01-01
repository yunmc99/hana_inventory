import { cpus, setPriority } from 'node:os';
import type { Models } from './models';
import { readPdfPage, readPhoto } from './read';

// Reads one page at a time in a process of its own (see pool.ts). The server answers phones first.
setPriority(10);

export type Job = { photo: Uint8Array } | { pdf: Uint8Array; page: number };

let models: Promise<Models> | undefined;
// Loaded only when there is a picture to read. One processor is left to the server.
const load = () => (models ??= import('./models').then((m) => m.loadModels(cpus().length - 1)));

process.on('message', async (job: Job) => {
  try {
    const page = 'pdf' in job ? await readPdfPage(load, Buffer.from(job.pdf), job.page) : await readPhoto(await load(), Buffer.from(job.photo));
    process.send!({ page });
  } catch (error) {
    process.send!({ error: String(error) });
  }
});
process.on('disconnect', () => process.exit());
