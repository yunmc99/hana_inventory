import type { ReadPart, Unit } from './invoice';
import { lineAmount, type Money } from './money';
import { parsePerBox } from './units';

/** What a person has to decide about one line. `missing` is about goods that were ordered but are not on the invoice. */
export type AskKind = 'unsure' | 'math' | 'unknown' | 'per_box' | 'lb_count' | 'free' | 'negative' | 'price_jump' | 'missing';
/** What a person has to decide about the whole invoice. */
export type InvoiceProblem = 'duplicate' | 'supplier' | 'number' | 'date' | 'pages' | 'twice' | 'counted' | 'total';

export interface CheckInput {
  kind: 'item' | 'charge';
  qty: number | null;
  unit: Unit | null;
  unitPrice: Money | null;
  amount: Money | null;
  size: string | null;
  out: boolean;
  unsure: ReadPart[];
  answered: AskKind[];
  /** How many pieces came, when the line is sold by weight. */
  lbCount: number | null;
}

/** What we know about the goods of a line. */
export interface KnownItem {
  perBox: number | null;
  /** Somebody has said that `perBox` is right. */
  perBoxOk: boolean;
  /** The last price for the same unit. */
  lastUnitPrice: Money | null;
  supply: boolean;
}

export const PRICE_JUMP = 0.3;

/** The numbers of a line that a person has to read. An unread code is another question: which product is it? */
export const unread = (line: Pick<CheckInput, 'unsure' | 'qty' | 'unit' | 'unitPrice' | 'amount'>) =>
  (['qty', 'unit', 'unitPrice', 'amount'] as const).filter((part) => line[part] === null || line.unsure.includes(part));

/** What to ask about a line, in the order to ask it. Nothing for a line that is clear. */
export function checkLine(line: CheckInput, known: KnownItem | null): AskKind[] {
  if (line.kind === 'charge' || line.out) return [];
  // With a number missing, nothing else can be judged yet.
  if (unread(line).length) return ['unsure'];
  const { qty, unit, unitPrice, amount } = line;
  const asks: AskKind[] = [];
  if (qty !== null && unitPrice !== null && amount !== null && lineAmount(qty, unitPrice) !== amount) asks.push('math');
  if ((qty ?? 0) < 0 || (amount ?? 0) < 0) asks.push('negative');
  else if (unitPrice === 0 || amount === 0) asks.push('free');
  if (!known) asks.push('unknown');
  else if (!known.supply) {
    const printed = parsePerBox(line.size ?? '');
    if (unit === 'box' && (!known.perBox || (!known.perBoxOk && printed !== null && printed !== known.perBox))) asks.push('per_box');
    if (unit === 'lb' && line.lbCount === null) asks.push('lb_count');
    // What came back or came for nothing says nothing about the price.
    if ((qty ?? 0) > 0 && (amount ?? 0) > 0 && unitPrice && known.lastUnitPrice && Math.abs(unitPrice - known.lastUnitPrice) >= PRICE_JUMP * known.lastUnitPrice - 1e-6) asks.push('price_jump');
  }
  return asks.filter((kind) => !line.answered.includes(kind));
}

/** The quantity that makes price and amount fit, when there is one. */
export function suggestQty(unitPrice: Money, amount: Money): number | null {
  const n = unitPrice ? Math.round(amount / unitPrice) : 0;
  return n !== 0 && lineAmount(n, unitPrice) === amount ? n : null;
}

/** What one number must be when the other two are right. */
export function follows({ qty, unitPrice, amount }: Pick<CheckInput, 'qty' | 'unitPrice' | 'amount'>, part: 'qty' | 'unitPrice' | 'amount'): number | null {
  if (part === 'qty') return unitPrice && amount ? suggestQty(unitPrice, amount) : null;
  if (part === 'amount') return qty !== null && unitPrice !== null ? lineAmount(qty, unitPrice) : null;
  return qty && amount !== null ? Math.round(amount / qty) : null;
}

export interface InvoiceCheck {
  supplierKnown: boolean;
  number: string | null;
  /** YYYY-MM-DD */
  date: string | null;
  total: Money | null;
  pageCount: number | null;
  missingPages: number[];
  lines: CheckInput[];
  /** The day each of its products was last counted. */
  countedOn: (string | null)[];
  duplicate: boolean;
  /** Two of its photos seem to show the same page. */
  twice?: boolean;
  answered: InvoiceProblem[];
}

export function checkInvoice(x: InvoiceCheck): InvoiceProblem[] {
  const problems: InvoiceProblem[] = [];
  if (x.duplicate) problems.push('duplicate');
  if (!x.supplierKnown) problems.push('supplier');
  if (x.number === null) problems.push('number');
  if (x.date === null) problems.push('date');
  if (x.missingPages.length) problems.push('pages');
  const twice = !!x.twice && !x.answered.includes('twice');
  if (twice) problems.push('twice');
  // Counted on that day or later: the goods may already be in the count.
  if (x.date !== null && x.countedOn.some((day) => day !== null && day >= x.date!)) problems.push('counted');
  const paid = x.lines.filter((l) => !l.out);
  // A page that is not here or is here twice, or a sum that is still to be read, would only make a false alarm.
  if (!twice && !x.missingPages.length && paid.every((l) => l.amount !== null) && x.total !== paid.reduce((sum, l) => sum + l.amount!, 0)) problems.push('total');
  return problems.filter((problem) => !x.answered.includes(problem));
}

/** How many pieces go into the stock, or out of it when the goods were sent back. Null when that is not known yet. */
export function stockCount({ got, unit, perBox, lbCount }: { got: number; unit: Unit; perBox: number | null; lbCount: number | null }): number | null {
  if (got === 0) return 0;
  if (unit === 'lb') return lbCount && got < 0 ? -lbCount : lbCount;
  if (unit === 'each') return got;
  return perBox && got * perBox;
}
