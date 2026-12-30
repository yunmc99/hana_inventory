import {
  type Area,
  type AskKind,
  checkInvoice,
  checkLine,
  type InvoiceLineState,
  type InvoicePageView,
  type InvoiceProblem,
  type InvoiceState,
  type KnownItem,
  type Layout,
  type Money,
  type OrderUnit,
  type ReadPart,
  type Unit,
} from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { dayIn } from '../day';
import type { Db, Tx } from '../db';
import { AppError } from '../errors';

export const NO_INVOICE = '없는 invoice예요.';

/** What a person said about the whole invoice. */
export interface InvoiceAnswers {
  pages?: true;
  total?: true;
  /** Whether the stock of the products that were counted since has these goods already. */
  counted?: boolean;
  /** Order line: whether it still comes. */
  missing?: Record<string, boolean>;
}

export type LineAnswers = Partial<Record<'math' | 'free' | 'negative' | 'price_jump', boolean>> & {
  /** The product was made from this line, so nobody can have counted it. */
  created?: true;
};

export interface LoadedLine {
  id: string;
  page: number;
  area: Area | null;
  kind: 'item' | 'charge';
  code: string | null;
  name: string;
  size: string | null;
  barcode: string | null;
  barcodeKey: string | null;
  qty: number | null;
  unit: Unit | null;
  unitPrice: Money | null;
  amount: Money | null;
  out: boolean;
  unsure: ReadPart[];
  answers: LineAnswers;
  answered: AskKind[];
  got: number | null;
  lbCount: number | null;
  later: boolean;
  itemId: string | null;
  productId: string | null;
  countedAt: Date | null;
  productName: string | null;
  productPerBox: number | null;
  known: KnownItem | null;
  /** The last price for the unit of the line, or for any unit when that could not be read. */
  last: Money | null;
  asks: AskKind[];
  state: InvoiceLineState;
}

export interface MissingLine {
  lineId: string;
  productId: string;
  left: number;
  unit: OrderUnit;
  sentAt: Date;
}

export interface Loaded {
  id: string;
  state: InvoiceState;
  error: string | null;
  supplierId: string | null;
  supplier: string | null;
  supplierName: string | null;
  number: string | null;
  numberKey: string | null;
  date: string | null;
  total: Money | null;
  layout: Layout | null;
  missingPages: number[];
  answers: InvoiceAnswers;
  doneAt: Date | null;
  pages: InvoicePageView[];
  duplicate: { id: string; doneAt: string } | null;
  /** Without the lines that turned out to be no goods. */
  lines: LoadedLine[];
  missing: MissingLine[];
  problems: InvoiceProblem[];
  sum: Money;
  counted: string[];
}

type App = Pick<FastifyInstance, 'timeZone'>;

/** Everything about an invoice, with what a person still has to decide. Nothing of that is stored: it follows from the rest. */
export async function loadInvoice(db: Db | Tx, app: App, id: string): Promise<Loaded> {
  type Head = Omit<Loaded, 'pages' | 'duplicate' | 'lines' | 'missing' | 'problems' | 'sum' | 'counted'> & { fixed: string[]; pageCount: number | null };
  const { rows: heads } = await db.query<Head>(
    `select v.id, v.state, v.error, v.supplier_id as "supplierId", s.name as supplier, v.supplier_name as "supplierName", v.number, v.number_key as "numberKey", v.on_date as date, v.total, v.layout,
       v.page_count as "pageCount", v.missing_pages as "missingPages", v.answers, v.fixed, v.done_at as "doneAt"
     from invoice v left join supplier s on s.id = v.supplier_id where v.id = $1`,
    [id],
  );
  const { fixed, pageCount, ...head } = heads[0] ?? missingInvoice();
  const { rows: pages } = await db.query<InvoicePageView>('select n, file_id as "fileId", width, height from invoice_page where invoice_id = $1 order by n', [id]);
  const checking = head.state === 'checking';
  const duplicate = checking ? await sameInvoice(db, head) : null;
  /** Without knowing the company there is nothing to ask about its goods. */
  const blocked = !head.supplierId || !!duplicate;

  const lines = (await loadLines(db, id)).map((line): LoadedLine => {
    const asks = checking && !blocked ? checkLine(line, line.known).filter((kind) => !(line.later && kind === 'unknown')) : [];
    const later = line.later && !line.known;
    const state = line.out ? 'out' : asks.length ? 'ask' : later ? 'later' : line.got !== null ? 'ok' : 'check';
    return { ...line, later, asks, state };
  });

  const goods = lines.filter((l) => l.productId && !l.out);
  const countedDay = (l: LoadedLine) => (l.countedAt ? dayIn(app.timeZone, l.countedAt) : null);
  const counted = goods.filter((l) => head.date && (countedDay(l) ?? '') >= head.date).map((l) => l.productName!);
  const answered = (['pages', 'total', 'counted'] as const).filter((kind) => head.answers[kind] !== undefined);
  const problems = checking
    ? checkInvoice({
        supplierKnown: !!head.supplierId,
        // An invoice without a number is fine once somebody said so.
        number: fixed.includes('number') ? (head.number ?? '') : head.number,
        date: head.date,
        total: head.total,
        pageCount,
        missingPages: head.missingPages,
        lines,
        countedOn: goods.map(countedDay),
        duplicate: !!duplicate,
        answered,
      })
    : [];
  return {
    ...head,
    pages,
    duplicate,
    lines,
    missing: checking && !blocked ? await missingGoods(db, app, head, lines) : [],
    problems: duplicate ? ['duplicate'] : blocked ? problems.filter((p) => p === 'supplier') : problems,
    sum: lines.reduce((sum, l) => sum + (l.out ? 0 : (l.amount ?? 0)), 0),
    counted: [...new Set(counted)],
  };
}

const missingInvoice = (): never => {
  throw new AppError('not_found', NO_INVOICE, 404);
};

async function sameInvoice(db: Db | Tx, head: Pick<Loaded, 'supplierId' | 'numberKey'>): Promise<Loaded['duplicate']> {
  const { rows } = await db.query<{ id: string; doneAt: Date }>(`select id, done_at as "doneAt" from invoice where supplier_id = $1 and number_key = $2 and state = 'done'`, [head.supplierId, head.numberKey]);
  return rows[0] ? { id: rows[0].id, doneAt: rows[0].doneAt.toISOString() } : null;
}

type LineRow = Omit<LoadedLine, 'known' | 'answered' | 'asks' | 'state'>;

async function loadLines(db: Db | Tx, invoiceId: string): Promise<(LineRow & Pick<LoadedLine, 'known' | 'answered'>)[]> {
  const { rows } = await db.query<LineRow & { supply: boolean | null; perBox: number | null; perBoxOk: boolean | null }>(
    `select l.id, l.page, l.area, l.kind, l.code, l.name, l.size, l.barcode, l.barcode_key as "barcodeKey", l.qty::float8 as qty, l.unit, l.unit_price as "unitPrice", l.amount, l.out, l.unsure, l.answers,
       l.got::float8 as got, l.lb_count as "lbCount", l.state = 'later' as later, i.id as "itemId", i.product_id as "productId", i.supply, i.per_box as "perBox", i.per_box_ok as "perBoxOk",
       p.counted_at as "countedAt", p.name as "productName", p.per_box as "productPerBox",
       (select h.unit_price from price_history h where h.supplier_item_id = i.id and h.unit = coalesce(l.unit, h.unit) and h.source_id is distinct from l.invoice_id
        order by h.on_date desc nulls last, h.created_at desc limit 1) as last
     from invoice_line l join invoice_page g on g.invoice_id = l.invoice_id and g.n = l.page
       left join supplier_item i on i.id = l.supplier_item_id left join product p on p.id = i.product_id
     where l.invoice_id = $1 and l.state <> 'drop' order by coalesce(g.page_no, g.n), g.n, l.sort, l.id`,
    [invoiceId],
  );
  return rows.map(({ supply, perBox, perBoxOk, ...line }) => ({
    ...line,
    answered: (Object.keys(line.answers) as (keyof LineAnswers)[]).filter((key) => key !== 'created'),
    known: line.productId || supply ? { perBox, perBoxOk: !!perBoxOk, lastUnitPrice: line.last, supply: !!supply && !line.productId } : null,
  }));
}

/** What was ordered from the company before this invoice, has not come yet, and is not on it. */
async function missingGoods(db: Db | Tx, app: App, head: Pick<Loaded, 'supplierId' | 'date' | 'answers'>, lines: LoadedLine[]): Promise<MissingLine[]> {
  const { rows } = await db.query<MissingLine>(
    `select l.id as "lineId", i.product_id as "productId", l.qty - l.received as "left", l.unit, o.sent_at as "sentAt"
     from order_line l join purchase_order o on o.id = l.order_id join supplier_item i on i.id = l.supplier_item_id
     where o.supplier_id = $1 and o.state = 'sent' and l.state = 'open' and i.product_id <> all($2) and ($3::date is null or (o.sent_at at time zone $4)::date <= $3)
     order by o.sent_at, l.sort`,
    [head.supplierId, lines.flatMap((l) => l.productId ?? []), head.date, app.timeZone],
  );
  return rows.filter((l) => head.answers.missing?.[l.lineId] === undefined);
}
