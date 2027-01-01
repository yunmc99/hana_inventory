// The reading service: only reads pages, on a computer of its own. deploy/google.sh starts it; elsewhere the server reads by itself.
import { cpus } from 'node:os';
import { loadModels } from './invoices/ocr/models';
import { readPdfPage, readPhoto } from './invoices/ocr/read';
import { readingService } from './invoices/ocr/service';

const models = loadModels(cpus().length);
const service = readingService({ photo: async (photo) => readPhoto(await models, photo), pdfPage: (pdf, page) => readPdfPage(() => models, pdf, page) }, { log: true });
await service.listen({ port: Number(process.env.PORT ?? 8081), host: '0.0.0.0' });
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => service.close());
