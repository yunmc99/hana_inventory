import { codeKey, lineAmount, MAX_COUNT, parsePerBox, ProductInput, type Unit } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { createProduct } from '../products/create';
import { lockProduct } from '../products/routes';
import { refreshSearch } from '../products/search';
import { finishLater, lockShop } from './finish';
import { type InvoiceAnswers, type LineAnswers, type Loaded, type LoadedLine, loadInvoice, NO_INVOICE } from './load';
import { matchLines } from './match';
import { addLine, numberKey } from './reading';

const Units = z.enum(['box', 'each', 'lb']);
const Qty = z.number().min(-MAX_COUNT).max(MAX_COUNT).multipleOf(0.001);
const Money = z.int();
/** What goes back has a negative quantity or amount, never a negative price. */
const Price = Money.min(0);
const Code = z.string().trim().max(40).transform((s) => (codeKey(s) ? s : null));

const Yes = z.literal(true);
export const Answer = z.union([
  z.strictObject({ ok: Yes }),
  z.strictObject({ got: z.int().min(0).max(MAX_COUNT) }),
  z.strictObject({ fix: z.strictObject({ qty: Qty, unit: Units, unitPrice: Price, amount: Money, code: Code, out: z.boolean() }).partial() }),
  z.strictObject({ answer: z.enum(['math', 'price_jump']), value: Yes }),
  z.strictObject({ answer: z.enum(['free', 'negative']), value: z.boolean() }),
  z.strictObject({ answer: z.literal('per_box'), value: z.int().min(1).max(MAX_COUNT) }),
  z.strictObject({ answer: z.literal('lb_count'), value: z.int().min(0).max(MAX_COUNT) }),
  z.strictObject({ bind: z.uuid() }),
  z.strictObject({ create: ProductInput.omit({ count: true }) }),
  z.strictObject({ supply: Yes }),
  z.strictObject({ later: Yes }),
  z.strictObject({ drop: Yes }),
  z.strictObject({ again: Yes }),
]);

export const Problem = z.union([
  z.strictObject({ kind: z.literal('supplier'), value: z.uuid() }),
  // The finished one that this is not.
  z.strictObject({ kind: z.literal('duplicate'), value: z.uuid() }),
  z.strictObject({ kind: z.literal('number'), value: z.string().trim().min(1).max(40).nullable() }),
  z.strictObject({ kind: z.literal('date'), value: z.iso.date() }),
  z.strictObject({ kind: z.literal('total'), value: z.union([Money, Yes]) }),
  z.strictObject({ kind: z.literal('pages'), value: Yes }),
  z.strictObject({ kind: z.literal('twice'), value: Yes }),
  z.strictObject({ kind: z.literal('counted'), value: z.boolean(), products: z.array(z.uuid()).min(1).max(500) }),
]);

export const Missing = z.strictObject({ orderLineIds: z.array(z.uuid()).min(1).max(500), wait: z.boolean() });

export const NewLineInput = z.strictObject({
  code: Code.nullable().default(null),
  name: z.string().trim().min(1, '이름을 넣어 주세요').max(200),
  size: z.string().trim().max(100).nullable().default(null),
  qty: Qty,
  unit: Units,
  unitPrice: Price,
  amount: Money.optional(),
});

type App = Pick<FastifyInstance, 'now' | 'timeZone'>;

const NOT_CHECKING: Record<string, string> = {
  done: '이미 입고한 invoice예요.',
  reading: '아직 읽고 있어요. 조금만 기다려 주세요.',
  failed: '못 읽은 장이 있어요. 다시 읽거나 다시 찍어 주세요.',
};

/** Locks an invoice, so that two phones answer one after the other. */
export async function lockInvoice(tx: Tx, id: string): Promise<string> {
  const { rows } = await tx.query<{ state: string }>('select state from invoice where id = $1 for update', [id]);
  if (!rows[0]) throw new AppError('not_found', NO_INVOICE, 404);
  return rows[0].state;
}

export async function openInvoice(tx: Tx, app: App, id: string): Promise<Loaded> {
  const state = await lockInvoice(tx, id);
  if (state !== 'checking') throw new AppError(state, NOT_CHECKING[state]!, 409);
  return loadInvoice(tx, app, id);
}

const set = (tx: Tx, lineId: string, columns: Record<string, unknown>) => {
  const all = Object.entries(columns);
  return tx.query(`update invoice_line set ${all.map(([column], i) => `${column} = $${i + 2}`).join(', ')} where id = $1`, [lineId, ...all.map(([, value]) => value)]);
};

/** The invoice while it is checked, or a done one for a line that was put off. */
async function openLine(tx: Tx, app: App, id: string, lineId: string): Promise<Loaded> {
  if ((await lockInvoice(tx, id)) !== 'done') return openInvoice(tx, app, id);
  await lockShop(tx, id);
  const invoice = await loadInvoice(tx, app, id);
  if (!invoice.lines.some((l) => l.id === lineId && l.waiting)) throw new AppError('done', NOT_CHECKING.done!, 409);
  return invoice;
}

export async function answerLine(tx: Tx, app: App, id: string, lineId: string, input: z.output<typeof Answer>) {
  const invoice = await openLine(tx, app, id, lineId);
  if (invoice.duplicate) throw new AppError('done', invoice.duplicate.sure ? NOT_CHECKING.done! : '이미 입고한 invoice인지 먼저 정해 주세요.', 409);
  if (!invoice.supplierId) throw new AppError('no_supplier', '어느 거래처인지 먼저 골라 주세요.', 409);
  if ('again' in input && invoice.state === 'checking') {
    // Also for a line that was put aside as no goods, which is no longer on the list.
    const { rowCount } = await tx.query(`update invoice_line set state = 'open', got = null, lb_count = null, answers = jsonb_strip_nulls(jsonb_build_object('created', answers->'created')) where id = $1 and invoice_id = $2 and kind = 'item'`, [lineId, id]);
    if (!rowCount) throw noLine();
    return askTotal(tx, id);
  }
  const line = invoice.lines.find((l) => l.id === lineId && l.kind === 'item');
  if (!line || 'again' in input) throw noLine();

  await apply(tx, app, invoice.supplierId, line, input);
  const now = (await loadInvoice(tx, app, id)).lines.find((l) => l.id === lineId);
  // Whoever answered the last question about a line has looked at the paper and the goods.
  if (now?.state === 'check' && (line.asks.length || line.later)) await set(tx, lineId, { got: came(now) });
  if ('fix' in input || 'drop' in input) await askTotal(tx, id);
  if (invoice.state === 'done') await finishLater(tx, app, id);
}

/** What was agreed to about the total was about other numbers. */
const askTotal = async (tx: Tx, id: string) => void (await tx.query(`update invoice set answers = answers - 'total' where id = $1`, [id]));

const noLine = () => new AppError('not_found', '없는 줄이에요.', 404);

/** What came if nobody says otherwise: what is printed, but nothing of what a person said did not come. */
const came = ({ answers, qty }: LoadedLine) => (answers.free === false || answers.negative === false ? 0 : qty);

async function apply(tx: Tx, app: App, supplierId: string, line: LoadedLine, input: Exclude<z.output<typeof Answer>, { again: true }>) {
  const { id } = line;
  if ('ok' in input) {
    if (line.asks.length) throw new AppError('ask_first', '애매한 것부터 정해 주세요.', 409);
    return set(tx, id, { got: came(line) });
  }
  if ('got' in input) return set(tx, id, line.unit === 'lb' ? { lb_count: input.got, got: input.got ? line.qty : 0 } : { got: (line.qty ?? 0) < 0 ? -input.got : input.got });
  if ('fix' in input) return fix(tx, line, input.fix, supplierId);
  if ('drop' in input) return set(tx, id, { state: 'drop' });
  if ('later' in input) return set(tx, id, { state: 'later' });
  if ('bind' in input) {
    await lockProduct(tx, input.bind);
    return bind(tx, supplierId, line, input.bind);
  }
  if ('create' in input) {
    const productId = await createProduct(tx, input.create, app.now());
    await set(tx, id, { answers: JSON.stringify({ ...line.answers, created: productId } satisfies LineAnswers) });
    await bind(tx, supplierId, line, productId);
    if (input.create.perBox) await tx.query('update supplier_item set per_box = $2, per_box_ok = true where id = (select supplier_item_id from invoice_line where id = $1)', [id, input.create.perBox]);
    return;
  }
  if ('supply' in input) return bind(tx, supplierId, line, null);
  if (input.answer === 'per_box') return tx.query('update supplier_item set per_box = $2, per_box_ok = true where id = $1', [line.itemId, input.value]);
  if (input.answer === 'lb_count') return set(tx, id, { lb_count: input.value, ...(line.got !== null && { got: input.value ? line.qty : 0 }) });
  // The minus can stand at any of the three numbers. From here on it is the quantity that says that the goods went back.
  const back = input.answer === 'negative' && { qty: -Math.abs(line.qty!), unit_price: Math.abs(line.unitPrice!) };
  return set(tx, id, { answers: JSON.stringify({ ...line.answers, [input.answer]: input.value }), ...back });
}

type Fix = { qty?: number; unit?: Unit; unitPrice?: number; amount?: number; code?: string | null; out?: boolean };

/** The app read it wrong. Everything that was said about the old numbers is forgotten. */
async function fix(tx: Tx, line: LoadedLine, change: Fix, supplierId: string) {
  const now = { ...line, ...change };
  const fits = now.qty !== null && now.unitPrice !== null && now.amount !== null && lineAmount(now.qty, now.unitPrice) === now.amount;
  // When three numbers fit together, none of them was read wrong.
  const settled = [...Object.keys(change), ...(fits ? ['qty', 'unitPrice', 'amount'] : [])];
  await set(tx, line.id, {
    qty: now.qty,
    unit: now.unit,
    unit_price: now.unitPrice,
    amount: now.amount,
    out: now.out,
    unsure: line.unsure.filter((part) => !settled.includes(part)),
    answers: JSON.stringify({ created: line.answers.created } satisfies LineAnswers),
    got: null,
  });
  if (change.code === undefined || change.code === line.code) return;
  await set(tx, line.id, { code: change.code, code_key: change.code && codeKey(change.code), supplier_item_id: null });
  await matchLines(tx, supplierId);
}

/** From now on the company's code means this product. Without a product it is something the shop uses itself. */
async function bind(tx: Tx, supplierId: string, line: LoadedLine, productId: string | null) {
  const supply = productId === null;
  let itemId = line.itemId;
  const before = line.productId;
  if (itemId) {
    await tx.query('update supplier_item set product_id = $2, supply = $3 where id = $1', [itemId, productId, supply]);
  } else {
    const size = line.size ?? '';
    const { rows } = await tx.query<{ id: string }>(
      `insert into supplier_item (supplier_id, code, code_key, name, name_en, size, per_box, product_id, supply) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (supplier_id, code_key) do update set product_id = excluded.product_id, supply = excluded.supply returning id`,
      [supplierId, line.code, line.code && codeKey(line.code), line.name || line.code || '이름 없음', /[가-힣]/.test(line.name) ? null : line.name || null, size, parsePerBox(size), productId, supply],
    );
    itemId = rows[0]!.id;
  }
  // Of a done invoice it stays put off until it is in the stock.
  await set(tx, line.id, { supplier_item_id: itemId, ...(!line.waiting && { state: 'open' }) });
  for (const id of new Set([before, productId])) if (id) await refreshSearch(tx, id);
  await matchLines(tx, supplierId);
}

/** Somebody says whether these products were counted with the goods or without them. It holds for that count only. */
async function answerCounted(tx: Tx, app: App, id: string, withThem: boolean, products: string[]) {
  const done = (await lockInvoice(tx, id)) === 'done';
  if (done) await lockShop(tx, id);
  const { lines, answers } = done ? await loadInvoice(tx, app, id) : await openInvoice(tx, app, id);
  const counted = { ...answers.counted };
  for (const { productId, countedAt } of lines) if (productId && countedAt && products.includes(productId)) counted[productId] = { at: countedAt.toISOString(), withThem };
  await tx.query('update invoice set answers = $2 where id = $1', [id, JSON.stringify({ ...answers, counted } satisfies InvoiceAnswers)]);
  if (done) await finishLater(tx, app, id);
}

export async function answerProblem(tx: Tx, app: App, id: string, input: z.output<typeof Problem>) {
  if (input.kind === 'counted') return answerCounted(tx, app, id, input.value, input.products);
  const { kind, value } = input;
  const { answers } = await openInvoice(tx, app, id);
  const fixed = (field: string) => tx.query('update invoice set fixed = array_append(array_remove(fixed, $2), $2) where id = $1', [id, field]);
  const answer = (more: InvoiceAnswers) => tx.query('update invoice set answers = $2 where id = $1', [id, JSON.stringify({ ...answers, ...more })]);
  if (kind === 'pages' || kind === 'twice') return answer({ [kind]: true });
  if (kind === 'duplicate') return answer({ others: [...(answers.others ?? []), value] });
  if (kind === 'total' && value === true) return answer({ total: true });
  await fixed(kind);
  if (kind === 'total') return tx.query('update invoice set total = $2 where id = $1', [id, value]);
  if (kind === 'date') return tx.query('update invoice set on_date = $2 where id = $1', [id, value]);
  if (kind === 'number') return tx.query('update invoice set number = $2, number_key = $3 where id = $1', [id, value, value && numberKey(value)]);
  const found = await tx.query('update invoice set supplier_id = $2 where id = $1 and exists (select 1 from supplier where id = $2)', [id, value]);
  if (!found.rowCount) throw new AppError('not_found', '없는 거래처예요.', 404);
  await tx.query(`update invoice_line set supplier_item_id = null, state = 'open' where invoice_id = $1 and state <> 'drop'`, [id]);
  await matchLines(tx, value);
}

export async function answerMissing(tx: Tx, app: App, id: string, { orderLineIds, wait }: z.output<typeof Missing>) {
  const { answers } = await openInvoice(tx, app, id);
  const missing = { ...answers.missing, ...Object.fromEntries(orderLineIds.map((line) => [line, wait])) };
  await tx.query('update invoice set answers = $2 where id = $1', [id, JSON.stringify({ ...answers, missing } satisfies InvoiceAnswers)]);
}

/** A line that is on the paper and was not found in the picture. */
export async function addMissedLine(tx: Tx, app: App, id: string, { amount, ...line }: z.output<typeof NewLineInput>) {
  const { supplierId, pages } = await openInvoice(tx, app, id);
  const { rows } = await tx.query<{ next: number }>('select coalesce(max(sort), 0) + 1 as next from invoice_line where invoice_id = $1', [id]);
  await addLine(tx, id, pages.at(-1)!.n, rows[0]!.next, { ...line, kind: 'item', barcode: null, amount: amount ?? lineAmount(line.qty, line.unitPrice), out: false, unsure: [], area: null, byHand: true });
  await askTotal(tx, id);
  if (supplierId) await matchLines(tx, supplierId);
}
