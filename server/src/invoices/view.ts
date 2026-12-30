import { type AskKind, type AskView, follows, type InvoiceRow, type InvoiceView, likelyPerBox, type LikeView, type LineView, type ProductRow, unread } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db';
import { listRows } from '../products/queries';
import { likely } from './likely';
import { type Loaded, type LoadedLine, loadInvoice } from './load';

type App = Pick<FastifyInstance, 'now' | 'timeZone'>;

const waiting = (v: Loaded) => ({
  leftToCheck: v.lines.filter((l) => l.kind === 'item' && l.state === 'check' && (v.state === 'checking' || l.waiting)).length,
  leftToAsk: v.problems.length + v.missing.length + v.lines.reduce((n, l) => n + l.asks.length, 0),
});

/** Whether nothing about it is open any more. */
export const settled = (v: Loaded): boolean => {
  const { leftToCheck, leftToAsk } = waiting(v);
  return v.state === 'checking' && leftToCheck + leftToAsk === 0 && v.lines.some((l) => l.kind === 'item');
};

export async function invoiceView(db: Db, app: App, id: string): Promise<InvoiceView> {
  const v = await loadInvoice(db, app, id);
  const items = v.lines.filter((l) => l.kind === 'item');
  const ids = [...items.flatMap((l) => l.productId ?? []), ...v.missing.map((m) => m.productId)];
  const products = new Map((await listRows(db, 'p.id = any($1)', [ids])).map((p) => [p.id, p]));
  const unknown = items.filter((l) => l.asks.includes('unknown'));
  const like = v.supplierId ? await likely(db, v.supplierId, unknown, items.flatMap((l) => l.code ?? []), new Set(v.missing.map((m) => m.productId))) : new Map<string, LikeView[]>();

  const asks: AskView[] = items.flatMap((l) => l.asks.map((kind) => ask(l, kind, like.get(l.id) ?? [])));
  for (const { lineId, productId, left, unit, sentAt } of v.missing) {
    asks.push({ kind: 'missing', lineId: null, order: { lineId, product: products.get(productId)!, left, unit, sentAt: sentAt.toISOString() }, parts: [], like: [], suggest: null, last: null });
  }
  return {
    id: v.id,
    state: v.state,
    error: v.error,
    supplier: v.supplierId ? { id: v.supplierId, name: v.supplier! } : null,
    supplierName: v.supplierName,
    number: v.number,
    date: v.date,
    total: v.total,
    sum: v.sum,
    pages: v.pages,
    missingPages: v.missingPages,
    problems: v.problems,
    duplicate: v.duplicate,
    twice: v.twice,
    counted: v.counted,
    lines: items.map((l) => lineView(l, products)),
    charges: v.lines.filter((l) => l.kind === 'charge').map(({ id: lineId, name, amount }) => ({ id: lineId, name, amount })),
    asks,
    ...waiting(v),
    canFinish: settled(v),
    done: v.applied && { ...v.applied.view, later: v.lines.filter((l) => l.waiting).length },
  };
}

const lineView = (l: LoadedLine, products: Map<string, ProductRow>): LineView => ({
  id: l.id,
  page: l.page,
  area: l.area,
  code: l.code,
  name: l.name,
  size: l.size,
  barcode: l.barcode,
  qty: l.qty,
  unit: l.unit,
  unitPrice: l.unitPrice,
  amount: l.amount,
  product: (l.productId && products.get(l.productId)) || null,
  supply: !!l.known?.supply,
  perBox: l.known?.perBox ?? null,
  lbCount: l.lbCount,
  got: l.got,
  state: l.state,
});

function ask(l: LoadedLine, kind: AskKind, like: LikeView[]): AskView {
  const parts = kind === 'unsure' ? unread(l) : [];
  const [only, ...more] = parts;
  const suggest =
    kind === 'per_box'
      ? (likelyPerBox(l.size ?? '') ?? l.known?.perBox ?? l.productPerBox)
      : kind === 'math'
        ? follows(l, 'qty')
        : only && only !== 'unit' && !more.length
          ? follows(l, only)
          : null;
  return { kind, lineId: l.id, order: null, parts, like: kind === 'unknown' ? like : [], suggest, last: l.last };
}

/** What is not finished comes first, the newest on top. */
export async function invoiceList(db: Db, app: App): Promise<InvoiceRow[]> {
  type Row = Omit<InvoiceRow, 'createdAt' | 'doneAt'> & { createdAt: Date; doneAt: Date | null };
  const { rows } = await db.query<Row>(
    `select v.id, v.state, coalesce(s.name, v.supplier_name) as supplier, v.number, v.on_date as date, v.total, v.created_at as "createdAt", v.done_at as "doneAt",
       (select count(*)::int from invoice_page g where g.invoice_id = v.id) as pages,
       (select count(*)::int from invoice_line l where l.invoice_id = v.id and v.state = 'done' and l.state = 'later') as left
     from invoice v left join supplier s on s.id = v.supplier_id order by v.state = 'done', coalesce(v.done_at, v.created_at) desc, v.id limit 100`,
  );
  const out: InvoiceRow[] = [];
  for (const { createdAt, doneAt, ...row } of rows) {
    if (row.state === 'checking') {
      const { leftToCheck, leftToAsk } = waiting(await loadInvoice(db, app, row.id));
      row.left = leftToCheck + leftToAsk;
    }
    out.push({ ...row, createdAt: createdAt.toISOString(), doneAt: doneAt?.toISOString() ?? null });
  }
  return out;
}
