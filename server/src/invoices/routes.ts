import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { openPdf } from '../files/pdf';
import { write } from '../once';
import { idParam } from '../params';
import { addMissedLine, Answer, answerLine, answerMissing, answerProblem, lockInvoice, Missing, NewLineInput, Problem } from './answer';
import { cancelInvoice } from './cancel';
import { finishInvoice } from './finish';
import { NO_INVOICE } from './load';
import { invoiceList, invoiceView } from './view';

const MOST_PAGES = 30;
const Input = z.union([z.strictObject({ photoIds: z.array(z.uuid()).min(1).max(MOST_PAGES) }), z.strictObject({ pdfId: z.uuid() })]);
const Photo = z.strictObject({ photoId: z.uuid() });

const NO_PHOTO = () => new AppError('not_found', '사진을 다시 올려 주세요.', 404);
const NO_PAGE = () => new AppError('not_found', '없는 장이에요.', 404);

const invoiceId = (req: FastifyRequest) => idParam(req, NO_INVOICE);
const pageNumber = (req: FastifyRequest) => {
  const n = z.coerce.number().int().min(1).max(MOST_PAGES).safeParse((req.params as { n: string }).n);
  if (!n.success) throw NO_PAGE();
  return n.data;
};

async function addPhotoPage(tx: Tx, id: string, n: number, photoId: string) {
  const { rowCount } = await tx.query(`insert into invoice_page (invoice_id, n, original_id) select $1, $2, id from file where id = $3 and mime = 'image/jpeg'`, [id, n, photoId]);
  if (!rowCount) throw NO_PHOTO();
}

/** Reads what is not read yet, whether the invoice was being checked or could not be read. What a person agreed to about its pages and its total was about other ones. */
const readAgain = (tx: Tx, id: string) => tx.query(`update invoice set state = 'reading', error = null, answers = answers - '{pages,twice,total}'::text[] where id = $1`, [id]);

async function notDone(tx: Tx, id: string) {
  const state = await lockInvoice(tx, id);
  if (state === 'done') throw new AppError('done', '이미 입고한 invoice예요.', 409);
  return state;
}

export function invoiceRoutes(app: FastifyInstance) {
  /** Starts only when the pages are in the database. */
  const thenRead = { done: (_body: unknown, req: FastifyRequest) => app.reading.start(invoiceId(req)) };

  app.get('/api/invoices', async () => invoiceList(app.db, app));
  app.get('/api/invoices/:id', async (req) => invoiceView(app.db, app, invoiceId(req)));

  write(
    app,
    'POST',
    '/api/invoices',
    Input,
    async (tx, input) => {
      const { rows } = await tx.query<{ id: string }>('insert into invoice (created_at) values ($1) returning id', [app.now()]);
      const { id } = rows[0]!;
      if ('photoIds' in input) {
        for (const [i, photoId] of input.photoIds.entries()) await addPhotoPage(tx, id, i + 1, photoId);
        return { id };
      }
      const pdf = await tx.query<{ bytes: Buffer }>(`select bytes from file where id = $1 and mime = 'application/pdf'`, [input.pdfId]);
      if (!pdf.rows[0]) throw new AppError('not_found', 'PDF를 다시 올려 주세요.', 404);
      const doc = await openPdf(pdf.rows[0].bytes);
      const pages = Math.min(doc.numPages, MOST_PAGES);
      await doc.loadingTask.destroy();
      await tx.query('insert into invoice_page (invoice_id, n, original_id, pdf_page) select $1, n, $2, n from generate_series(1, $3::int) n', [id, input.pdfId, pages]);
      return { id };
    },
    { done: ({ id }: { id: string }) => app.reading.start(id) },
  );

  write(
    app,
    'POST',
    '/api/invoices/:id/read',
    z.unknown(),
    async (tx, _input, req) => {
      const id = invoiceId(req);
      if ((await notDone(tx, id)) !== 'failed') return;
      // With every page read and still nothing on them, reading them once more is all that is left to try.
      const unread = await tx.query('select 1 from invoice_page where invoice_id = $1 and read is null', [id]);
      if (!unread.rowCount) await tx.query('update invoice_page set read = null, file_id = null, fresh = true where invoice_id = $1 and original_id is not null', [id]);
      await readAgain(tx, id);
    },
    thenRead,
  );

  write(
    app,
    'PUT',
    '/api/invoices/:id/pages/:n',
    Photo,
    async (tx, { photoId }, req) => {
      const [id, n] = [invoiceId(req), pageNumber(req)];
      await notDone(tx, id);
      const { rows } = await tx.query<{ last: number }>('select max(n) as last from invoice_page where invoice_id = $1', [id]);
      if (n > rows[0]!.last + 1) throw NO_PAGE();
      await tx.query('delete from invoice_page where invoice_id = $1 and n = $2', [id, n]);
      await addPhotoPage(tx, id, n, photoId);
      await readAgain(tx, id);
    },
    thenRead,
  );

  // The same page was photographed twice, or it belongs to another invoice.
  write(
    app,
    'DELETE',
    '/api/invoices/:id/pages/:n',
    z.unknown(),
    async (tx, _input, req) => {
      const [id, n] = [invoiceId(req), pageNumber(req)];
      await notDone(tx, id);
      const others = await tx.query('select 1 from invoice_page where invoice_id = $1 and n <> $2', [id, n]);
      if (!others.rowCount) throw new AppError('last_page', '한 장뿐이에요. invoice를 지워 주세요.', 409);
      const gone = await tx.query('delete from invoice_page where invoice_id = $1 and n = $2', [id, n]);
      if (!gone.rowCount) throw NO_PAGE();
      await tx.query('delete from invoice_line where invoice_id = $1 and page = $2 and not by_hand', [id, n]);
      await tx.query('update invoice_line set page = (select max(n) from invoice_page where invoice_id = $1) where invoice_id = $1 and page = $2', [id, n]);
      await readAgain(tx, id);
    },
    thenRead,
  );

  write(app, 'POST', '/api/invoices/:id/lines', NewLineInput, (tx, input, req) => addMissedLine(tx, app, invoiceId(req), input));

  write(app, 'POST', '/api/invoices/:id/lines/:lineId', Answer, (tx, input, req) => {
    const lineId = z.uuid().safeParse((req.params as { lineId: string }).lineId);
    if (!lineId.success) throw new AppError('not_found', '없는 줄이에요.', 404);
    return answerLine(tx, app, invoiceId(req), lineId.data, input);
  });

  write(app, 'POST', '/api/invoices/:id/problem', Problem, async (tx, input, req) => void (await answerProblem(tx, app, invoiceId(req), input)));

  write(app, 'POST', '/api/invoices/:id/missing', Missing, (tx, input, req) => answerMissing(tx, app, invoiceId(req), input));

  write(app, 'POST', '/api/invoices/:id/finish', z.unknown(), (tx, _input, req) => finishInvoice(tx, app, invoiceId(req)));

  write(app, 'POST', '/api/invoices/:id/cancel', z.unknown(), (tx, _input, req) => cancelInvoice(tx, app, invoiceId(req)));

  write(app, 'DELETE', '/api/invoices/:id', z.unknown(), async (tx, _input, req) => {
    const id = invoiceId(req);
    if ((await lockInvoice(tx, id)) === 'done') throw new AppError('done', '입고를 먼저 취소해 주세요.', 409);
    const { rows } = await tx.query<{ files: string[] }>('select array_remove(array_agg(original_id) || array_agg(file_id), null) as files from invoice_page where invoice_id = $1', [id]);
    await tx.query('delete from invoice where id = $1', [id]);
    await tx.query('delete from file f where f.id = any($1) and not exists (select 1 from invoice_page g where g.original_id = f.id or g.file_id = f.id)', [rows[0]!.files]);
  });
}
