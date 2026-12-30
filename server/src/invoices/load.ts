import {
  type Area,
  type AskKind,
  checkInvoice,
  checkLine,
  type DoneView,
  type InvoiceLineState,
  type InvoicePageView,
  type InvoiceProblem,
  type InvoiceState,
  type InvoiceView,
  type KnownItem,
  type Layout,
  type Money,
  type OrderUnit,
  type ReadPart,
  stockCount,
  type Unit,
} from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { dayIn } from '../day';
import type { Db, Tx } from '../db';
import { AppError } from '../errors';

export const NO_INVOICE = '없는 invoice예요.';

/** What a person said about the whole invoice. */
export interface InvoiceAnswers {
  /** Finished invoices that looked like this one and are not. */
  others?: string[];
  pages?: true;
  twice?: true;
  total?: true;
  /** Product: whether the count that was made `at` that time has these goods already. A later count is another question. */
  counted?: Record<string, { at: string; withThem: boolean }>;
  /** Order line: whether it still comes. */
  missing?: Record<string, boolean>;
}

export type LineAnswers = Partial<Record<'math' | 'free' | 'negative' | 'price_jump', boolean>> & {
  /** The product that was made from this line, so nobody can have counted it. The line may mean another one by now. */
  created?: string;
};

export interface LoadedLine {
  id: string;
  page: number;
  byHand: boolean;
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
  /** Nobody knows yet what it is. */
  later: boolean;
  /** It was put off, and the invoice is in the stock without it. */
  waiting: boolean;
  itemId: string | null;
  productId: string | null;
  countedAt: Date | null;
  /**
   * These goods may be in the stock already. `since`: somebody counted the product on the day of the invoice or later.
   * `new`: it was counted when it was registered, maybe with these goods in hand, but then at most that many of them.
   */
  counted: 'since' | 'new' | null;
  /** What a person said about that count. null: nobody has yet. */
  inCount: boolean | null;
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
  duplicate: InvoiceView['duplicate'];
  twice: InvoiceView['twice'];
  /** Without the lines that turned out to be no goods. */
  lines: LoadedLine[];
  missing: MissingLine[];
  problems: InvoiceProblem[];
  sum: Money;
  counted: string[];
  applied: Applied | null;
}

/** What the finish changed. Enough to take it all back. */
export interface Applied {
  view: Omit<DoneView, 'later'>;
  stock: { movementId: number; at: string }[];
  receipts: { id: string; used: number }[];
  received: { lineId: string; received: number }[];
  /** Order lines the company had none for, and those that will not come any more. */
  out: string[];
  closed: string[];
  /** What we knew about the paper of the company before. */
  company?: { id: string; name: string | null; layout: Layout | null };
}

type App = Pick<FastifyInstance, 'now' | 'timeZone'>;

/** Everything about an invoice, with what a person still has to decide. Nothing of that is stored: it follows from the rest. */
export async function loadInvoice(db: Db | Tx, app: App, id: string): Promise<Loaded> {
  type Head = Omit<Loaded, 'pages' | 'duplicate' | 'twice' | 'lines' | 'missing' | 'problems' | 'sum' | 'counted'> & { fixed: string[]; pageCount: number | null };
  const { rows: heads } = await db.query<Head>(
    `select v.id, v.state, v.error, v.supplier_id as "supplierId", s.name as supplier, v.supplier_name as "supplierName", v.number, v.number_key as "numberKey", v.on_date as date, v.total, v.layout,
       v.page_count as "pageCount", v.missing_pages as "missingPages", v.answers, v.fixed, v.applied, v.done_at as "doneAt"
     from invoice v left join supplier s on s.id = v.supplier_id where v.id = $1`,
    [id],
  );
  const { fixed, pageCount, ...head } = heads[0] ?? missingInvoice();
  const { rows: paper } = await db.query<InvoicePageView & { no: number | null }>('select n, file_id as "fileId", width, height, page_no as no from invoice_page where invoice_id = $1 order by n', [id]);
  const checking = head.state === 'checking';
  const duplicate = checking ? await sameInvoice(db, head, fixed.includes('number') && !!head.numberKey) : null;
  /** Without knowing the company there is nothing to ask about its goods. */
  const blocked = !head.supplierId || !!duplicate;

  const rows = await loadLines(db, id);
  const early = await earlyGoods(db, app, head, rows);
  const lines = rows.map((line): LoadedLine => {
    const waiting = head.state === 'done' && line.later;
    const asks = (checking && !blocked) || waiting ? checkLine(line, line.known).filter((kind) => !(line.later && kind === 'unknown' && checking)) : [];
    const later = line.later && !line.known;
    const state = line.out ? 'out' : asks.length ? 'ask' : later ? 'later' : line.got !== null ? 'ok' : 'check';
    const said = line.productId ? head.answers.counted?.[line.productId] : undefined;
    const inCount = said && said.at === line.countedAt?.toISOString() ? said.withThem : null;
    return { ...line, later, waiting, asks, state, counted: maybeCounted(line, head.date, app.timeZone, early, rows), inCount };
  });

  // Once the invoice is in the stock, only what was put off can still ask anything.
  const open = head.state === 'done' ? lines.filter((l) => l.waiting) : lines;
  const counted = open.filter((l) => l.counted && l.inCount === null);
  const twice = checking && !head.answers.twice ? samePage(paper, rows) : null;
  const answered = (['pages', 'twice', 'total'] as const).filter((kind) => head.answers[kind] !== undefined);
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
        countedOn: counted.map(() => head.date),
        duplicate: !!duplicate,
        twice: !!twice,
        answered,
      })
    : counted.length
      ? (['counted'] as const).slice()
      : [];
  return {
    ...head,
    pages: paper.map(({ no: _no, ...page }) => page),
    duplicate,
    twice,
    lines,
    missing: checking && !blocked ? await missingGoods(db, app, head, lines) : [],
    problems: duplicate ? ['duplicate'] : blocked ? problems.filter((p) => p === 'supplier') : problems,
    sum: lines.reduce((sum, l) => sum + (l.out ? 0 : (l.amount ?? 0)), 0),
    counted: [...new Set(counted.map((l) => l.productId!))],
  };
}

const missingInvoice = (): never => {
  throw new AppError('not_found', NO_INVOICE, 404);
};

/** The number can be read wrong or not be there at all, so the company, the day and the total count too, unless a person has typed the number. */
async function sameInvoice(db: Db | Tx, head: Pick<Loaded, 'supplierId' | 'numberKey' | 'date' | 'total' | 'answers'>, typed: boolean): Promise<Loaded['duplicate']> {
  const { rows } = await db.query<{ id: string; doneAt: Date; sure: boolean }>(
    `select id, done_at as "doneAt", number_key is not distinct from $2 and $2 is not null as sure from invoice
     where supplier_id = $1 and state = 'done' and (number_key = $2 or (not $6 and on_date = $3 and total = $4 and id <> all($5))) order by sure desc, done_at desc limit 1`,
    [head.supplierId, head.numberKey, head.date, head.total, head.answers.others ?? [], typed],
  );
  return rows[0] ? { ...rows[0], doneAt: rows[0].doneAt.toISOString() } : null;
}

/** The first photo that shows what another one before it shows: the same page number, or without numbers mostly the same goods. */
function samePage(pages: { n: number; no: number | null }[], lines: LineRow[]): Loaded['twice'] {
  const goods = new Map(pages.map(({ n }) => [n, new Set(lines.filter((l) => l.page === n && l.kind === 'item' && !l.byHand).map((l) => l.code ?? l.name))]));
  for (const [i, page] of pages.entries()) {
    for (const before of pages.slice(0, i)) {
      const [a, b] = [goods.get(page.n)!, goods.get(before.n)!];
      const both = [...a].filter((what) => b.has(what)).length;
      const same = page.no !== null && before.no !== null ? page.no === before.no : both > 0 && both >= 0.6 * Math.max(a.size, b.size);
      if (same) return { n: page.n, like: before.n };
    }
  }
  return null;
}

type LineRow = Omit<LoadedLine, 'known' | 'answered' | 'asks' | 'state' | 'waiting' | 'counted' | 'inCount'>;
type KnownLine = LineRow & Pick<LoadedLine, 'known' | 'answered'>;

async function loadLines(db: Db | Tx, invoiceId: string): Promise<KnownLine[]> {
  const { rows } = await db.query<LineRow & { supply: boolean | null; perBox: number | null; perBoxOk: boolean | null }>(
    `select l.id, l.page, l.by_hand as "byHand", l.area, l.kind, l.code, l.name, l.size, l.barcode, l.barcode_key as "barcodeKey", l.qty::float8 as qty, l.unit, l.unit_price as "unitPrice", l.amount, l.out, l.unsure, l.answers,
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

export interface EarlyGoods {
  id: string;
  productId: string;
  remaining: number;
  source: 'order' | 'register';
  createdAt: Date;
}

const DAY = 86_400_000;

/** Goods of this company that went into the stock before their invoice came, the oldest first. */
export async function earlyGoods(db: Db | Tx, app: App, invoice: Pick<Loaded, 'supplierId' | 'date'>, lines: Pick<LoadedLine, 'productId'>[]): Promise<EarlyGoods[]> {
  const products = lines.flatMap((l) => l.productId ?? []);
  if (!products.length) return [];
  // Goods that came more than three days before the day on the paper came with another invoice.
  const { rows } = await db.query<EarlyGoods>(
    `select id, product_id as "productId", remaining, source, created_at as "createdAt" from pre_receipt
     where product_id = any($1) and remaining > 0 and (supplier_id = $2 or supplier_id is null) and created_at > $3 and ($4::date is null or (created_at at time zone $5)::date >= $4::date - 3)
     order by created_at, id`,
    [products, invoice.supplierId, new Date(app.now().getTime() - 60 * DAY), invoice.date, app.timeZone],
  );
  return rows;
}

/** Whether only a person can say if the last count has these goods. */
function maybeCounted(line: KnownLine, date: string | null, timeZone: string, early: EarlyGoods[], lines: KnownLine[]): LoadedLine['counted'] {
  if (line.out || !line.countedAt || !date) return null;
  const mine = early.filter((r) => r.productId === line.productId);
  // All of them came in before their invoice.
  const counts = lines.filter((l) => l.productId === line.productId && !l.out).map(pieces);
  const received = mine.reduce((sum, r) => sum + (r.source === 'order' ? r.remaining : 0), 0);
  if (counts.every((n) => n !== null) && received >= counts.reduce<number>((sum, n) => sum + n!, 0)) return null;
  const registered = mine.filter((r) => r.source === 'register');
  if (registered.some((r) => r.createdAt.getTime() === line.countedAt!.getTime())) return 'new';
  if (dayIn(timeZone, line.countedAt) >= date) return 'since';
  return registered.length ? 'new' : null;
}

/** How many pieces of a line came, as far as anybody has said. */
export const pieces = (l: Pick<LoadedLine, 'got' | 'qty' | 'unit' | 'known' | 'lbCount'>): number | null => {
  const got = l.got ?? l.qty;
  return got === null || !l.unit ? null : stockCount({ got, unit: l.unit, perBox: l.known?.perBox ?? null, lbCount: l.lbCount });
};
