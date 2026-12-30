import { type AskKind, codeKey, type Money, type ReadPart, toMoney, unread } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { readingPhoto } from '../src/files/routes';
import { Files } from '../src/files/store';
import { openPdf } from '../src/files/pdf';
import { type LoadedLine, loadInvoice } from '../src/invoices/load';
import { compose, knownSuppliers } from '../src/invoices/reading';

/** What a person read on the paper. Goods the company had none for have an amount of 0. */
export interface Answer {
  file: string;
  code: string;
  qty: number;
  price: Money;
  amount: Money;
}

/** What the app made of a line, with what it would ask about it. */
export type Line = Pick<LoadedLine, 'code' | 'qty' | 'unitPrice' | 'amount' | 'out' | 'asks'> & { unread: ReadPart[] };

export interface Score {
  lines: number;
  right: number;
  /** Asked because something on the paper could not be read, or did not add up. */
  unread: number;
  /** Read well, and asked for another reason: goods the app does not know yet, goods for free, goods sent back. */
  other: number;
  /** Codes of the lines that are wrong and that nobody would be asked about. */
  wrong: string[];
}

/** file,code,qty,price,amount: one line of an invoice each. */
export function answersOf(csv: string): Answer[] {
  return csv.split(/\r?\n/).flatMap((row, i) => {
    const [file, code, ...numbers] = row.split(',').map((cell) => cell.trim().replace(/^"(.*)"$/, '$1'));
    const [qty, price, amount] = [Number(numbers[0]), toMoney(numbers[1] ?? ''), toMoney(numbers[2] ?? '')];
    if (!row.trim() || (i === 0 && Number.isNaN(qty))) return [];
    if (!file || !code || !numbers[0] || Number.isNaN(qty) || price === null || amount === null) throw new Error(`정답표 ${i + 1}째 줄을 못 읽었습니다: ${row}`);
    return [{ file, code, qty, price, amount }];
  });
}

type Part = 'code' | 'qty' | 'unitPrice' | 'amount';

/** The numbers a person looks at when they answer. */
const LOOKS: Partial<Record<AskKind, Part[]>> = { unknown: ['code'], math: ['qty', 'unitPrice', 'amount'], price_jump: ['unitPrice', 'amount'], free: ['unitPrice', 'amount'], negative: ['qty', 'amount'] };

function mistakes(line: Line, a: Answer): Part[] {
  const wrong: Part[] = codeKey(line.code ?? '') === codeKey(a.code) ? [] : ['code'];
  if (line.out && !a.amount) return wrong;
  if (line.qty !== a.qty) wrong.push('qty');
  if (line.unitPrice !== a.price) wrong.push('unitPrice');
  if (line.amount !== a.amount) wrong.push('amount');
  return wrong;
}

export function score(lines: Line[], answers: Answer[]): Score {
  const result: Score = { lines: answers.length, right: 0, unread: 0, other: 0, wrong: [] };
  const left = [...lines];
  const pairs: [Line, Answer][] = [];
  // Those that fit in every number go first, so that two lines with one code do not get mixed up.
  const pair = (open: Answer[], fits: (l: Line, a: Answer) => boolean) =>
    open.filter((a) => {
      const at = left.findIndex((l) => fits(l, a));
      if (at >= 0) pairs.push([left.splice(at, 1)[0]!, a]);
      return at < 0;
    });
  const sameCode = (l: Line, a: Answer) => !mistakes(l, a).includes('code');
  const lost = [(l: Line, a: Answer) => !mistakes(l, a).length, sameCode, (l: Line, a: Answer) => mistakes(l, a).join() === 'code'].reduce(pair, answers);

  for (const [line, a] of pairs) {
    const wrong = mistakes(line, a);
    const looked = new Set<string>([...line.asks.flatMap((kind) => LOOKS[kind] ?? []), ...(line.asks.includes('unsure') ? line.unread : [])]);
    if (wrong.some((part) => !looked.has(part))) result.wrong.push(a.code);
    else if (!line.asks.length) result.right++;
    else if (wrong.length || line.asks.some((kind) => kind === 'unsure' || kind === 'math' || kind === 'price_jump')) result.unread++;
    else result.other++;
  }
  result.wrong.push(...lost.map((a) => a.code), ...left.filter((l) => !l.asks.length).map((l) => l.code ?? '?'));
  return result;
}

type Shop = Pick<FastifyInstance, 'db' | 'reader' | 'now' | 'timeZone'>;

export interface Tried {
  pages: number;
  /** Whether it was found on the paper. */
  supplier: boolean;
  number: boolean;
  date: boolean;
  /** The lines add up to the total on the paper. */
  total: boolean;
  lines: Line[];
}

const isPdf = (bytes: Buffer) => bytes.subarray(0, 1024).includes('%PDF-');

/** Reads a photo or a PDF as if somebody had put it in, and leaves nothing of it behind. */
export async function tryInvoice(shop: Shop, bytes: Buffer): Promise<Tried> {
  const tx = await shop.db.connect();
  try {
    await tx.query('begin');
    const suppliers = await knownSuppliers(tx);
    const { rows } = await tx.query<{ id: string }>('insert into invoice (created_at) values ($1) returning id', [shop.now()]);
    const { id } = rows[0]!;
    const original = await new Files().save(tx, 'image/jpeg', Buffer.from('trial'), shop.now());
    let n = 0;
    const add = async ({ page, width, height }: Awaited<ReturnType<Shop['reader']['photo']>>) =>
      tx.query('insert into invoice_page (invoice_id, n, original_id, read, width, height, page_no) values ($1, $2, $3, $4, $5, $6, $7)', [id, ++n, original, JSON.stringify(page), width, height, page.pageNo]);
    if (isPdf(bytes)) {
      const doc = await openPdf(bytes);
      const pages = doc.numPages;
      await doc.loadingTask.destroy();
      for (let page = 1; page <= pages; page++) await add(await shop.reader.pdfPage(bytes, page, suppliers));
    } else {
      await add(await shop.reader.photo((await readingPhoto(bytes)).data, suppliers));
    }
    await compose(tx, shop, id);
    const v = await loadInvoice(tx, shop, id);
    return {
      pages: n,
      supplier: !!v.supplierId,
      number: !!v.number,
      date: !!v.date,
      total: v.total !== null && !v.problems.includes('total'),
      lines: v.lines.filter((l) => l.kind === 'item').map((l) => ({ code: l.code, qty: l.qty, unitPrice: l.unitPrice, amount: l.amount, out: l.out, asks: l.asks, unread: unread(l) })),
    };
  } finally {
    await tx.query('rollback').finally(() => tx.release());
  }
}
