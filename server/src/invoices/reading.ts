import { setTimeout as wait } from 'node:timers/promises';
import { barcodeKey, codeKey, type KnownSupplier, type Layout, MAX_COUNT, mergePages, type Money, nameKey, type ReadPage, toMoney, type Unit } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { dayIn } from '../day';
import { type Db, inTx, type Tx } from '../db';
import { matchLines } from './match';

const NO_LINES = '상품 줄을 못 찾았어요. invoice 전체가 보이게 다시 찍어 주세요.';
const BROKEN = '읽다가 잘못됐어요. 다시 읽거나 다시 찍어 주세요.';
const NOT_READ = (n: number) => `${n}번째 장을 못 읽었어요. 다시 읽거나 다시 찍어 주세요.`;

export interface Reading {
  /** Reads the pages of an invoice that nobody has read yet. Call it after they are in the database. Settles when it goes on by itself, long before it is done. */
  start(invoiceId: string): Promise<void>;
  /** Goes on with what was being read when the server stopped. */
  resume(): Promise<void>;
  /** Until nothing is being read. */
  idle(): Promise<void>;
}

type App = Pick<FastifyInstance, 'db' | 'files' | 'reader' | 'now' | 'timeZone' | 'log'>;

export function invoiceReading(app: App): Reading & { busy(): boolean; stop(): Promise<void> } {
  const running = new Map<string, Promise<void>>();
  const stopping = new AbortController();

  const start = async (id: string) => {
    const mine: Promise<void> = (running.get(id) ?? Promise.resolve())
      .then(() => readInvoice(app, id, stopping.signal))
      .catch((error) => giveUp(app, id, error, stopping.signal))
      .finally(() => {
        if (running.get(id) === mine) running.delete(id);
      });
    running.set(id, mine);
  };
  const idle = async () => {
    while (running.size) await Promise.all(running.values());
  };
  return {
    start,
    idle,
    busy: () => running.size > 0,
    async resume() {
      const { rows } = await app.db.query<{ id: string }>(`select id from invoice where state = 'reading' order by created_at`);
      await Promise.all(rows.map(({ id }) => start(id)));
    },
    async stop() {
      stopping.abort();
      await app.reader.close();
      await idle();
    },
  };
}

/** Says that it did not work, so that nobody waits for it. When the database cannot be reached, as soon as it can. */
async function giveUp(app: App, id: string, error: unknown, stopping: AbortSignal) {
  app.log.error(error);
  while (!stopping.aborted) {
    try {
      return void (await app.db.query(`update invoice set state = 'failed', error = $2 where id = $1 and state = 'reading'`, [id, BROKEN]));
    } catch (again) {
      app.log.error(again);
      await wait(1000, undefined, { signal: stopping }).catch(() => {});
    }
  }
}

interface Unread {
  n: number;
  original_id: string;
  pdf_page: number | null;
}

async function readInvoice(app: App, id: string, stopping: AbortSignal) {
  for (;;) {
    const { rows: unread } = await app.db.query<Unread>(
      `select g.n, g.original_id, g.pdf_page from invoice_page g join invoice v on v.id = g.invoice_id
       where g.invoice_id = $1 and v.state = 'reading' and g.read is null order by g.n`,
      [id],
    );
    if (stopping.aborted) return;
    if (!unread.length) {
      if (await inTx(app.db, (tx) => compose(tx, app, id))) return;
      continue;
    }
    const suppliers = await knownSuppliers(app.db);
    let well = true;
    const next = async () => {
      for (let page; well && (page = unread.shift()); ) if (!(await readOne(app, id, page, suppliers, stopping))) well = false;
    };
    // Every page that was begun is waited for, so that two readings of one invoice never run into each other.
    const ends = await Promise.allSettled(Array.from({ length: app.reader.atOnce }, next));
    for (const end of ends) if (end.status === 'rejected') throw end.reason;
    if (!well) return;
  }
}

/** False when the invoice is not to be read on. */
async function readOne(app: App, id: string, { n, original_id, pdf_page }: Unread, suppliers: KnownSupplier[], stopping: AbortSignal): Promise<boolean> {
  try {
    // The pages before this one took a while. It may have been deleted or photographed again.
    const wanted = await app.db.query(`select 1 from invoice_page g join invoice v on v.id = g.invoice_id where v.id = $1 and v.state = 'reading' and g.n = $2 and g.original_id = $3`, [id, n, original_id]);
    if (!wanted.rowCount) return true;
    const file = await app.files.read(app.db, original_id);
    if (!file) throw new Error('The photo is gone.');
    const { page, image, width, height } = pdf_page ? await app.reader.pdfPage(file.bytes, pdf_page, suppliers) : await app.reader.photo(file.bytes, suppliers);
    await inTx(app.db, async (tx) => {
      // The page may have been photographed again, or the whole invoice deleted, while we read.
      const still = await tx.query('select 1 from invoice_page where invoice_id = $1 and n = $2 and original_id = $3 for update', [id, n, original_id]);
      if (!still.rowCount) return;
      const fileId = await app.files.save(tx, 'image/jpeg', image, app.now());
      await tx.query('update invoice_page set read = $3, file_id = $4, width = $5, height = $6, page_no = $7, fresh = true where invoice_id = $1 and n = $2', [
        id,
        n,
        JSON.stringify(page),
        fileId,
        width,
        height,
        page.pageNo,
      ]);
    });
    return true;
  } catch (error) {
    // The server is going down. It reads this page when it is back.
    if (stopping.aborted) return false;
    app.log.error(error);
    const failed = await app.db.query(
      `update invoice v set state = 'failed', error = $4 from invoice_page g where v.id = $1 and v.state = 'reading' and g.invoice_id = v.id and g.n = $2 and g.original_id = $3`,
      [id, n, original_id, NOT_READ(n)],
    );
    return !failed.rowCount;
  }
}

export async function knownSuppliers(db: Db | Tx): Promise<KnownSupplier[]> {
  const { rows } = await db.query<KnownSupplier>(
    `select s.id, s.name, s.invoice_layout as layout, array(select i.code from supplier_item i where i.supplier_id = s.id and i.code is not null order by i.code) as codes from supplier s order by s.id`,
  );
  return rows;
}

const DAY = 86_400_000;

/** Ten million dollars. Nobody sends an invoice for more. */
const MOST = 1e11;
/** A number that cannot be was read wrong. */
const within = (n: number | null, most: number) => (n !== null && Math.abs(n) <= most ? n : null);
const money = (text: string | null): Money | null => within(text === null ? null : toMoney(text), MOST);

/** Makes the lines of the pages that were just read, and what the pages say together. False when a page is still to be read. */
export async function compose(tx: Tx, app: Pick<App, 'now' | 'timeZone'>, id: string): Promise<boolean> {
  const { rows: found } = await tx.query<{ fixed: string[]; supplier_id: string | null }>(`select fixed, supplier_id from invoice where id = $1 and state = 'reading' for update`, [id]);
  const invoice = found[0];
  if (!invoice) return true;
  const { rows: pages } = await tx.query<{ n: number; read: ReadPage | null; fresh: boolean }>('select n, read, fresh from invoice_page where invoice_id = $1 order by n', [id]);
  if (pages.some((p) => !p.read)) return false;
  const all = mergePages(pages.map((p) => p.read!));

  for (const [i, { n, fresh }] of pages.entries()) {
    if (!fresh) continue;
    await tx.query('delete from invoice_line where invoice_id = $1 and page = $2 and not by_hand', [id, n]);
    for (const [sort, line] of all.lines.filter((l) => l.page === i + 1).entries()) {
      await addLine(tx, id, n, sort, {
        ...line,
        qty: within(line.qty === null ? null : Number(line.qty), MAX_COUNT),
        unitPrice: money(line.unitPrice),
        amount: money(line.amount),
      });
    }
  }
  await tx.query('update invoice_page set fresh = false where invoice_id = $1', [id]);

  const supplier = all.supplierId ?? (all.supplier && (await sameNamed(tx, all.supplier)));
  // A day that cannot be was read wrong.
  const near = (days: number) => dayIn(app.timeZone, new Date(app.now().getTime() + days * DAY));
  const date = all.date && all.date <= near(7) && all.date >= near(-365) ? all.date : null;
  const { rowCount: goods } = await tx.query(`select 1 from invoice_line where invoice_id = $1 and kind = 'item'`, [id]);
  const keep = (field: string) => invoice.fixed.includes(field);
  await tx.query(
    `update invoice set state = $2, error = $3, layout = $4, page_count = $5, missing_pages = $6, supplier_name = $7,
       supplier_id = case when $8 then supplier_id else $9::uuid end, number = case when $10 then number else $11 end, number_key = case when $10 then number_key else $12 end,
       on_date = case when $13 then on_date else $14::date end, total = case when $15 then total else $16::bigint end where id = $1`,
    [
      id,
      goods ? 'checking' : 'failed',
      goods ? null : NO_LINES,
      all.layout && JSON.stringify(all.layout satisfies Layout),
      all.pageCount,
      all.missingPages,
      supplier ? null : all.supplier,
      keep('supplier'),
      supplier,
      keep('number'),
      all.number,
      all.number && numberKey(all.number),
      keep('date'),
      date,
      keep('total'),
      money(all.total),
    ],
  );
  const now = keep('supplier') ? invoice.supplier_id : supplier;
  if (now !== invoice.supplier_id) await tx.query('update invoice_line set supplier_item_id = null where invoice_id = $1', [id]);
  if (now) await matchLines(tx, now);
  return true;
}

/** Two numbers with the same key are the same invoice. */
export const numberKey = (number: string) => nameKey(number).toUpperCase() || null;

async function sameNamed(tx: Tx, printed: string): Promise<string | null> {
  const { rows } = await tx.query<{ id: string; name: string; invoice_name: string | null }>('select id, name, invoice_name from supplier');
  const key = nameKey(printed);
  const same = rows.filter((s) => key && (nameKey(s.name) === key || nameKey(s.invoice_name ?? '') === key));
  // With two of them, a person has to say which.
  return same.length === 1 ? same[0]!.id : null;
}

export interface NewLine {
  kind: 'item' | 'charge';
  code: string | null;
  name: string;
  size: string | null;
  barcode: string | null;
  qty: number | null;
  unit: Unit | null;
  unitPrice: number | null;
  amount: number | null;
  out: boolean;
  unsure: string[];
  area: object | null;
  byHand?: boolean;
}

export async function addLine(tx: Tx, invoiceId: string, page: number, sort: number, l: NewLine): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    `insert into invoice_line (invoice_id, page, sort, area, kind, code, code_key, name, size, barcode, barcode_key, qty, unit, unit_price, amount, out, unsure, by_hand)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) returning id`,
    [
      invoiceId,
      page,
      sort,
      l.area && JSON.stringify(l.area),
      l.kind,
      l.code,
      l.code && codeKey(l.code),
      l.name,
      l.size,
      l.barcode,
      l.barcode && barcodeKey(l.barcode),
      l.qty,
      l.unit,
      l.unitPrice,
      l.amount,
      l.out,
      l.unsure,
      l.byHand ?? false,
    ],
  );
  return rows[0]!.id;
}
