import { barcodeKey } from './barcode';
import type { Area, KnownSupplier, Layout, ReadInvoice, ReadLine, ReadPage, ReadPart, Unit, Word } from './invoice';
import { readHead } from './invoice-head';
import { median, type Piece, pieces, settle, type Straight, straighten } from './invoice-lines';
import { type Count, foldCode, printedCount, printedMoney, printedSize, printedUnit } from './invoice-numbers';
import { lineAmount, toMoney } from './money';
import { codeKey, nameKey } from './text';

interface Row {
  row: number;
  code: { text: string; sure: boolean } | null;
  /** The words of the line itself, and those of the lines around it that belong to it. */
  own: Piece[];
  more: Piece[];
}

interface Sum {
  text: string;
  value: number;
  piece: Piece;
}

const EMPTY: ReadPage = { supplierId: null, supplier: null, number: null, date: null, pageNo: null, pageCount: null, total: null, layout: null, lines: [] };

/**
 * Turns the words of one page into invoice lines. Nothing is made up: a number that was not read is null, and a line
 * whose quantity, price and amount do not fit together says so in `unsure`.
 */
export function readPage(words: Word[], size: { width: number; height: number }, suppliers: KnownSupplier[]): ReadPage {
  if (!words.length) return EMPTY;
  const flat = straighten(words);
  const all = pieces(flat);
  const sums = findSums(all);
  const { supplier, hits } = findSupplier(flat, all, sums, suppliers);
  const table = findRows(all, sums, hits);
  const { rows } = table;
  const layout = findLayout(table, sums, supplier?.layout ?? null);
  const lines = readRows(rows, sums, layout, table);
  // What is out of stock can stand under the total.
  const gone = lines.filter(({ line }) => line.out).map(({ row }) => row);
  const last = (rows.findLast((row) => !gone.includes(row)) ?? rows.at(-1))?.row ?? null;
  const { totals, ...head } = readHead(flat, all, last);
  const page = head.pageNo ?? 1;
  const items = lines.map(({ row, line }) => ({ ...line, page, area: areaOf([...row.own, ...row.more], size) }));
  const paid = [...items, ...readCharges(all, sums, last, new Set(gone.flatMap((row) => row.own)), size).map((line) => ({ ...line, page }))];
  return { supplierId: supplier?.id ?? null, supplier: supplier ? null : printedName(flat), ...head, total: pickTotal(totals, paid), totals, layout, lines: paid };
}

/** What was owed before can stand on the paper too. The total of this invoice is the one that its lines add up to. */
function pickTotal(totals: string[], lines: Pick<ReadLine, 'amount' | 'out'>[]): string | null {
  const sum = lines.reduce((all, l) => all + (l.out || l.amount === null ? 0 : (toMoney(l.amount) ?? 0)), 0);
  return totals.find((total) => toMoney(total) === sum) ?? totals[0] ?? null;
}

const near = (a: number, b: number, within: number) => Math.abs(a - b) < within;

/** The middle value of the five points that are closest by. Columns lean on a photo, so only the neighbors count. */
const around = (row: number, points: { row: number; at: number }[]): number =>
  median([...points].sort((a, b) => Math.abs(a.row - row) - Math.abs(b.row - row)).slice(0, 5).map((p) => p.at));

/** The place that most points share. Later weights break ties. */
function crowd<T extends { at: number; weight: number }>(points: T[], within: number): T[] {
  let best: T[] = [];
  let most = 0;
  for (const p of points) {
    const group = points.filter((o) => near(o.at, p.at, within));
    const weight = group.reduce((sum, o) => sum + o.weight, 0);
    if (weight > most) [best, most] = [group, weight];
  }
  return best;
}

function findSums(all: Piece[]): Map<Piece, Sum> {
  const sums = new Map<Piece, Sum>();
  all.forEach((piece, i) => {
    const text = printedMoney(piece.t);
    const next = all[i + 1];
    // "4.23 OZ" is a size.
    if (text === null || (next?.from === piece.from && /^(?:FL|[O0]Z|LBS?|KG|GR?|ML|L|FZ|Z|#)\b/i.test(next.t))) return;
    sums.set(piece, { text, value: toMoney(text)!, piece });
  });
  return sums;
}

interface Hit {
  piece: Piece;
  code: string;
  sure: boolean;
}

function findSupplier(flat: Straight[], all: Piece[], sums: Map<Piece, Sum>, suppliers: KnownSupplier[]) {
  const texts = flat.map((w) => nameKey(w.t));
  const single = new Set(all.map((p) => nameKey(p.t)));
  let best: { supplier: KnownSupplier; hits: Hit[]; score: number } | null = null;
  for (const supplier of suppliers) {
    const hits = findCodes(all, supplier.codes);
    const name = nameKey(supplier.name);
    const named = name.length >= 3 && (/^[a-z]{3,4}$/.test(name) ? single.has(name) : texts.some((t) => t.includes(name)));
    const score = new Set(hits.map((h) => h.code)).size + (named ? 3 : 0);
    if (score && score > (best?.score ?? 0)) best = { supplier, hits, score };
  }
  // Short numbers can be a code of a company this page is not from.
  const lines = new Set([...sums.keys()].map((p) => Math.round(p.row / p.h))).size;
  return best && (best.score >= 3 || best.score * 3 >= lines) ? best : { supplier: null, hits: [] };
}

/** "AB1234GN)SESAME" is a code with its name stuck to it, but "AB1234G" and "AB1234-100" are other codes than "AB1234". */
function isNamed(text: string, length: number): boolean {
  const name = text.replace(new RegExp(`^(?:[^0-9A-Z]*[0-9A-Z]){${length}}`, 'i'), '');
  return !looksLikeCode(text) && /\p{L}{3}/u.test(name);
}

function findCodes(all: Piece[], codes: string[]): Hit[] {
  const known = new Map<string, string[]>();
  for (const code of codes) {
    const fold = foldCode(code);
    if (fold.length >= 4) known.set(fold, [...(known.get(fold) ?? []), code]);
  }
  const long = [...known.keys()].filter((fold) => fold.length >= 6);
  return all.flatMap((piece) => {
    const fold = foldCode(piece.t);
    const match = known.has(fold) ? fold : long.find((code) => fold.startsWith(code) && isNamed(piece.t, code.length));
    if (!match) return [];
    const same = known.get(match)!;
    const exact = same.find((code) => codeKey(code) === codeKey(piece.t));
    const code = exact ?? (same.length === 1 ? same[0]! : null);
    return [{ piece, code: code ?? piece.t, sure: code !== null }];
  });
}

const TITLES = /^(?:ITEM|CODE|QTY|QUANTITY|QUANTITIES|UNIT|UOM|UM$|SIZE|PACK|DESCRIPTION|PRICE|AMOUNT|TOTAL|EXT|SHIPPED|CASE|EACH|PIECE|UPC)/;
const looksLikeCode = (t: string) => /^(?=(?:.*\d){2})[A-Z0-9][A-Z0-9-]{3,11}$/i.test(t) && (t.match(/\d/g) ?? []).length < 11;

interface Table {
  rows: Row[];
  /** Words above the first line that name the columns. */
  titles: Piece[];
  /** Half of what may lie between a word and the middle of its line. */
  reach: number;
}

function findRows(all: Piece[], sums: Map<Piece, Sum>, hits: Hit[]): Table {
  const h = median(all.map((p) => p.h));
  const money = [...sums.keys()];
  const paid = (row: number, reach: number) => money.filter((m) => near(m.row, row, reach)).length;

  // A code is where most of the codes with a price in their line stand. The same number elsewhere is something else.
  const priced = hits.filter((hit) => paid(hit.piece.row, 0.6 * h) > 0);
  const known = crowd((priced.length ? priced : hits).map(({ piece }) => ({ at: piece.left, row: piece.row, weight: 1 })), 3 * h);
  const column = known.length ? known : codeColumn(all, group(money, 0.5 * h).filter((l) => l.length > 1), h);
  const inColumn = (p: Piece) => column.length > 0 && near(p.left, around(p.row, column), 2.5 * h);
  const isHit = new Map(hits.map((hit) => [hit.piece, hit]));
  const marks = all.filter((p) => inColumn(p) && !sums.has(p) && (isHit.has(p) || looksLikeCode(p.t)));
  const top = Math.min(...marks.filter((p) => isHit.has(p) || paid(p.row, 0.5 * h) > 1).map((p) => p.row));
  settle(all, marks.filter((p) => p.row >= top), all.filter((p) => sums.has(p) || printedUnit(p.t)));

  const codes = marks.filter((p) => isHit.has(p)).sort((a, b) => a.row - b.row).filter((p, i, list) => !i || p.row - list[i - 1]!.row >= 0.5 * h);
  const table = marks.filter((p) => isHit.has(p) || paid(p.row, 0.5 * h) > 1).map((p) => p.row).sort((a, b) => a - b);
  const apart = median(table.slice(1).map((row, i) => row - table[i]!)) || 2 * h;
  const reach = Math.min(0.75 * h, 0.42 * Math.max(apart, h));

  const found: { row: number; code: Row['code'] }[] = codes.map((p) => ({ row: p.row, code: { text: isHit.get(p)!.code, sure: isHit.get(p)!.sure } }));
  const free = (row: number) => !found.some((f) => near(f.row, row, 1.2 * reach));
  // Lines whose code we do not know, or whose code was not read.
  for (const p of marks) if (free(p.row) && ((p.row > table[0]! && p.row < table.at(-1)!) || paid(p.row, reach) > 1)) found.push({ row: p.row, code: { text: p.t, sure: true } });
  for (const line of group(money.filter((m) => free(m.row)), 0.5 * h)) {
    const row = median(line.map((m) => m.row));
    if (line.length > 1 && free(row) && isGoods(all.filter((p) => near(p.row, row, reach)), sums)) found.push({ row, code: null });
  }
  found.sort((a, b) => a.row - b.row);

  const rows = found.map((f): Row => ({ ...f, own: [], more: [] }));
  const first = rows[0]?.row ?? 0;
  const titles = all.filter((p) => p.row < first - reach && p.row > first - 9 * h && TITLES.test(lettersOf([p])));
  const under = Math.max(...titles.map((t) => t.row), -Infinity) + 0.6 * h;
  for (const p of all) {
    const nearest = rows.reduce<Row | null>((best, r) => (!best || Math.abs(r.row - p.row) < Math.abs(best.row - p.row) ? r : best), null);
    if (nearest && near(nearest.row, p.row, reach)) nearest.own.push(p);
    else if (p.row > under) {
      // What goes on under a line belongs to it; only the last bit before the next line is that one's.
      const i = rows.findIndex((r) => r.row > p.row);
      const [before, after] = [i < 0 ? rows.at(-1) : rows[i - 1], i < 0 ? undefined : rows[i]];
      const space = before && after ? after.row - before.row : 1.2 * apart;
      if (before && p.row - before.row < Math.min(0.62 * space, 3 * h)) before.more.push(p);
      else if (after && after.row - p.row < Math.min(0.38 * space, 1.5 * h)) after.more.push(p);
    }
  }
  for (const r of rows) {
    r.own.sort((a, b) => a.x - b.x);
    r.more = group(r.more, 0.4 * h).flatMap((line) => line.sort((a, b) => a.x - b.x));
  }
  return { rows, titles, reach };
}

/** Puts things of about the same height together. */
function group(items: Piece[], within: number): Piece[][] {
  const out: Piece[][] = [];
  for (const p of [...items].sort((a, b) => a.row - b.row)) {
    const last = out.at(-1);
    if (last && p.row - last.at(-1)!.row < within) last.push(p);
    else out.push([p]);
  }
  return out;
}

/** Where the codes stand on the page of a company we do not know. */
function codeColumn(all: Piece[], lines: Piece[][], h: number) {
  const points = lines.flatMap((line) => {
    const row = median(line.map((m) => m.row));
    return all.filter((p) => near(p.row, row, 0.6 * h) && looksLikeCode(p.t) && printedMoney(p.t) === null).map((p) => ({ at: p.left, row: p.row, weight: 1, t: p.t }));
  });
  const column = crowd(points, 1.5 * h);
  return column.length >= 2 && new Set(column.map((c) => c.t)).size > column.length / 2 ? column : [];
}

const NOT_GOODS = /TOTAL|BALANCE|AMOUNTDUE|PAYTHIS|DEPOSIT|PAYMENT/;
/** Paid back when the empty bottles come back. A deposit without such a word was paid before. */
const EMPTIES = /(?:BOTTLE|CAN|CONTAINER|PALLET|KEG|CRATE)S?DEPOSIT|^CRV/;
const CHARGE = /DELIVERY|FREIGHT|SHIPPING|HANDLING|FUEL|SURCHARGE|DISCOUNT|ALLOWANCE|CREDIT|TAX|FEE|PALLET|SERVICE/;
const OFF = /DISCOUNT|ALLOWANCE|CREDIT/;
const lettersOf = (words: Piece[]) => words.map((p) => p.t).join('').toUpperCase().replace(/[^A-Z]/g, '');

/** Two sums stand in the line, one a whole number of times the other, and it is no total or charge. */
function isGoods(words: Piece[], sums: Map<Piece, Sum>): boolean {
  const text = lettersOf(words);
  const values = words.flatMap((p) => sums.get(p)?.value ?? []);
  return !NOT_GOODS.test(text) && !CHARGE.test(text) && values.some((a, i) => values.some((b, j) => i !== j && a > 0 && b >= a && b % a === 0));
}

const sumsOf = (row: Row, sums: Map<Piece, Sum>): Sum[] => row.own.flatMap((p) => sums.get(p) ?? []);
const wholeTimes = (price: number, amount: number): number | null => {
  if (price <= 0) return null;
  const n = Math.round(Math.abs(amount) / price);
  return n >= 1 && Math.abs(n * price - Math.abs(amount)) < 60 ? n * Math.sign(amount) : null;
};

/** The two places where price times quantity gives the amount most often. */
function findLayout({ rows, titles }: Table, sums: Map<Piece, Sum>, known: Layout | null): Layout | null {
  const lines = rows
    .filter((row) => !saysOut(row.own))
    .map((row) => ({ row: row.row, m: sumsOf(row, sums), counts: row.own.flatMap((p) => printedCount(p.t)?.value ?? []), weighed: row.own.some((p) => printedUnit(p.t) === 'lb') }))
    .filter((l) => l.m.length > 1);
  if (!lines.length) return known;
  const usual = (n: number) => lines.filter((l) => l.m.length === n).length;
  const n = known && usual(known.n) * 3 >= lines.length ? known.n : lines.map((l) => l.m.length).sort((a, b) => usual(b) - usual(a) || a - b)[0]!;
  // "10.00" can be a quantity. Times the price it gives the amount as well as the price times it does.
  const isCount = Array.from({ length: n }, (_, i) => {
    const column = lines.filter((l) => l.m.length === n).map(({ row, m }) => ({ row, at: m[i]!.piece.x }));
    const off = (t: Piece) => Math.abs(t.x - around(t.row, column));
    const title = [...titles].sort((a, b) => off(a) - off(b))[0];
    return title !== undefined && COUNTED.test(title.t) && off(title) < 4 * title.h;
  });
  let best: Layout | null = null;
  let most = -Infinity;
  for (let price = 0; price < n; price++) {
    for (let amount = 0; amount < n; amount++) {
      if (price === amount || isCount[price] || isCount[amount]) continue;
      let score = known?.n === n && known.price === price && known.amount === amount ? 3 : 0;
      // Without titles the price is the one next to the amount.
      if (amount === price + 1) score += 0.5;
      for (const { m, counts, weighed } of lines) {
        if (m.length !== n || !m[price]!.value) continue;
        const [p, a] = [m[price]!.value, m[amount]!.value];
        const times = wholeTimes(p, a);
        if (times !== null) score += counts.some((c) => Math.abs(c) === Math.abs(times)) ? 2 : 1;
        else score += counts.some((c) => c % 1 && lineAmount(c, p) === a) ? (weighed ? 2 : 1) : -1;
      }
      if (score > most) [best, most] = [{ n, price, amount }, score];
    }
  }
  return best;
}

/** What stands over the quantities. */
const COUNTED = /^(?:QTY|QUANTIT|SHIPPED)/i;

/** "OUT OF STOCK", also when a letter of it was not read. */
const OUT = /UT?OFST?OCK|OUTFSTOCK|SOLDOUT|BACKORDER/;
const saysOut = (words: Piece[]) => OUT.test(lettersOf(words)) || ['OUT', 'STOCK'].every((w) => words.some((p) => lettersOf([p]) === w));

type Read = { row: Row; line: Omit<ReadLine, 'page' | 'area'> };

function readRows(rows: Row[], sums: Map<Piece, Sum>, layout: Layout | null, { titles, reach }: Table): Read[] {
  const h = median(rows.flatMap((r) => r.own.map((p) => p.h)));
  // Where each sum ends, learned from the lines on which all of them were read.
  const isFull = (row: Row) => sumsOf(row, sums).length === layout?.n && !saysOut(row.own);
  const full = rows.filter(isFull).map((row) => ({ row, m: sumsOf(row, sums) }));
  const edges = Array.from({ length: layout?.n ?? 0 }, (_, i) => full.map(({ row, m }) => ({ row: row.row, at: m[i]!.piece.right })));
  const pick = (row: Row): [Sum | null, Sum | null] => {
    const m = sumsOf(row, sums);
    if (!layout) return [null, null];
    if (isFull(row)) return [m[layout.price]!, m[layout.amount]!];
    if (!full.length) return [null, null];
    const at = edges.map((e) => around(row.row, e));
    const apart = Math.min(...at.slice(1).map((x, i) => x - at[i]!), Infinity);
    const one = (i: number) => m.filter((s) => near(s.piece.right, at[i]!, Math.min(1.6 * h, 0.45 * apart))).sort((a, b) => Math.abs(a.piece.right - at[i]!) - Math.abs(b.piece.right - at[i]!))[0] ?? null;
    return [one(layout.price), one(layout.amount)];
  };
  const paid = rows.map((row) => {
    const [price, amount] = pick(row);
    return { row, price, amount, times: price && amount ? wholeTimes(price.value, amount.value) : null };
  });

  const counts = findCounts(paid, titles, h);
  const units = findUnits(rows, counts.main, titles, h);
  const seen = units.length > 0 || paid.some(({ row }) => counts.of(row)?.unit);
  const common = repeated(rows);

  let gone = false;
  return paid.map(({ row, price, amount, times }) => {
    const used = new Set<Piece>([...row.own.filter((p) => sums.has(p))]);
    const count = counts.of(row);
    if (count) used.add(count.piece);
    const unitPiece = row.own.find((p) => printedUnit(p.t) && units.length && near(p.x, around(row.row, units), 2 * h));
    if (unitPiece) used.add(unitPiece);

    // A heading such as "OUT OF STOCK" is about the lines under it, unless this very line has nothing to pay.
    const [here, close] = [saysOut(row.own), saysOut(row.more)];
    const nothing = !amount?.value && !price?.value;
    // "Item out of stock" can stand where the amount would be, after the price.
    const out = (nothing && (close || gone || count?.value === 0)) || (here && !amount?.value);
    gone = !nothing ? here || close : gone || (close && !here);

    const unsure = new Set<ReadPart>();
    if (!row.code || !row.code.sure) unsure.add('code');
    let qty = count?.text ?? null;
    if (!out) {
      if (!price) unsure.add('unitPrice');
      if (!amount) unsure.add('amount');
      if (price && amount && (price.value || amount.value)) {
        const signed = count && amount.value < 0 && count.value > 0 ? -count.value : (count?.value ?? null);
        if (signed !== null && signed === times) qty = String(times);
        else if (signed !== null && signed % 1 && lineAmount(signed, price.value) === amount.value) qty = count!.text;
        else if (times !== null) {
          // The 1 is so thin that it is missed most often, and then price and amount are the same sum read twice.
          if (count || Math.abs(times) !== 1) unsure.add('qty');
          qty = count ? count.text : String(times);
        } else for (const part of ['qty', 'unitPrice', 'amount'] as const) unsure.add(part);
      } else if (qty === null) unsure.add('qty');
    }
    const unit = count?.unit ?? (unitPiece && printedUnit(unitPiece.t)) ?? counts.titled(row) ?? (seen ? null : 'box');
    if (!unit && !out) unsure.add('unit');
    if (!out && unit !== 'lb' && Number(qty) % 1) unsure.add('qty');
    const order: ReadPart[] = ['code', 'qty', 'unit', 'unitPrice', 'amount'];
    return {
      row,
      line: {
        kind: 'item' as const,
        code: row.code?.text ?? null,
        ...describe(row, used, common, reach),
        qty,
        unit,
        unitPrice: price?.text ?? null,
        amount: amount?.text ?? null,
        out,
        unsure: order.filter((part) => unsure.has(part)),
      },
    };
  });
}

type Paid = { row: Row; price: Sum | null; amount: Sum | null; times: number | null };

/** Finds the quantities: the numbers that, times the price, give the amount stand in one or two columns. */
function findCounts(paid: Paid[], titles: Piece[], h: number) {
  const thin = (p: Piece): Count | null => printedCount(p.t) ?? (/^[Il|!]$/.test(p.t) ? { text: '1', value: 1, unit: null } : null);
  const points = paid.flatMap(({ row, price, amount, times }) =>
    row.own.flatMap((piece) => {
      const count = piece === price?.piece || piece === amount?.piece ? null : printedCount(piece.t);
      if (!count || !price || !amount) return [];
      const fits = times !== null ? Math.abs(count.value) === Math.abs(times) : count.value % 1 && lineAmount(count.value, price.value) === amount.value;
      // A line number is 1 only once, so the bigger quantities say more.
      return fits ? [{ at: piece.x, row: row.row, weight: Math.abs(count.value) === 1 ? 1 : 3, from: row }] : [];
    }),
  );
  let main: { at: number; row: number }[] = crowd(points, 1.5 * h);
  if (!main.length) main = titles.filter((t) => COUNTED.test(t.t)).map((t) => ({ at: t.x, row: t.row }));
  const inMain = (row: Row) => row.own.some((p) => main.length > 0 && near(p.x, around(row.row, main), 1.5 * h) && thin(p));
  const other = crowd(points.filter((p) => !inMain(p.from)), 1.5 * h);

  const title = (column: { at: number; row: number }[]): Unit | null => {
    if (!column.length) return null;
    const at = median(column.map((c) => c.at));
    const over = titles.filter((t) => /^(?:CASES?|CS|BOX|EACH|EA|PCS?|PIECES?)$/i.test(t.t) && near(t.x, at, 3 * h)).sort((a, b) => Math.abs(a.x - at) - Math.abs(b.x - at))[0];
    return over ? printedUnit(over.t) : null;
  };
  const two = { main: title(main), other: title(other) };
  const split = two.main !== null && two.other !== null && two.main !== two.other;

  const find = (row: Row) => {
    for (const column of split ? [main, other] : [main]) {
      if (!column.length) continue;
      const at = around(row.row, column);
      const piece = row.own.filter((p) => near(p.x, at, 1.5 * h) && thin(p)).sort((a, b) => Math.abs(a.x - at) - Math.abs(b.x - at))[0];
      if (piece) return { ...thin(piece)!, piece, column };
    }
    return null;
  };
  return { main, of: find, titled: (row: Row): Unit | null => (split ? (find(row)?.column === other ? two.other : find(row) ? two.main : null) : null) };
}

/** The column of CS and EA. It is next to the quantities or has a title: BAG and BOX also stand in names. */
function findUnits(rows: Row[], counts: { at: number; row: number }[], titles: Piece[], h: number): { at: number; row: number }[] {
  const at = [...(counts.length ? [median(counts.map((c) => c.at))] : []), ...titles.filter((t) => /^(?:UNIT|UOM|U\/?M)$/i.test(t.t)).map((t) => t.x)];
  return crowd(
    rows.flatMap((row) => row.own.filter((p) => printedUnit(p.t) && at.some((x) => near(p.x, x, 5 * h))).map((p) => ({ at: p.x, row: row.row, weight: 1 }))),
    2 * h,
  );
}

const lettersIn = (t: string) => (t.match(/\p{L}/gu) ?? []).length;

/** Words such as KOREA or DRY that stand on many lines tell nothing about the goods. */
function repeated(rows: Row[]): Set<string> {
  const seen = new Map<string, number>();
  for (const row of rows) for (const t of new Set(row.own.map((p) => nameKey(p.from.t)))) seen.set(t, (seen.get(t) ?? 0) + 1);
  return new Set([...seen].filter(([, n]) => n >= 3 && n > rows.length / 5).map(([t]) => t));
}

function describe(row: Row, used: Set<Piece>, common: Set<string>, reach: number) {
  const words = [...row.own, ...row.more];
  const barcode = words.map((p) => p.t.replace(/\D/g, '')).find((digits, i) => digits.length >= 11 && /^[\d-]+$/.test(words[i]!.t) && !barcodeKey(digits).startsWith('raw:')) ?? null;
  const code = row.code && foldCode(row.code.text);
  const texts = [...new Set(words.map((p) => p.from))]
    .map((from) => ({ from, t: words.filter((p) => p.from === from && !used.has(p) && !(code && foldCode(p.t) === code) && !/^[\d-]{8,}$/.test(p.t)).map((p) => p.t).join(' ') }))
    .filter(({ from, t }) => t && !common.has(nameKey(from.t)) && !OUT.test(t.toUpperCase().replace(/[^A-Z]/g, '')));
  const main = texts.reduce<(typeof texts)[number] | null>((best, x) => (lettersIn(x.t) > lettersIn(best?.t ?? '') ? x : best), null);
  if (!main) return { name: '', size: texts.map(({ t }) => printedSize(t)?.size).find(Boolean) ?? null, barcode };

  // A long name goes on right under itself. With a size of its own, that text is the same name in another language.
  const left = (w: Straight) => w.x - w.w / 2;
  const goesOn = texts.filter((x) => x !== main && Math.abs(x.from.row - main.from.row) > reach && near(left(x.from), left(main.from), 2 * main.from.h) && lettersIn(x.t) > 2 && !(printedSize(x.t) && printedSize(main.t)));
  const lines = [main, ...goesOn].sort((a, b) => a.from.row - b.from.row).map((x) => x.t);
  const sizes = [...lines, ...texts.filter((x) => x !== main && !goesOn.includes(x)).map((x) => x.t)].flatMap((t) => printedSize(t) ?? []);
  const size = (sizes.find((s) => s.parts) ?? sizes[0])?.size ?? null;
  const name = lines
    .map((t) => {
      const inside = printedSize(t);
      return inside?.parts ? t.slice(0, inside.at) : t;
    })
    .join(' ')
    .replace(/\(\s*\)|^[^\p{L}\p{N}(]+|[\s,_-]+$/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return { name, size, barcode };
}

function areaOf(words: Piece[], { width, height }: { width: number; height: number }): Area | null {
  if (!words.length) return null;
  const part = (n: number, of: number) => Math.min(1, Math.max(0, n / of));
  const [left, right] = [Math.min(...words.map((p) => p.left)), Math.max(...words.map((p) => p.right))];
  const [top, bottom] = [Math.min(...words.map((p) => p.from.y - p.h / 2)), Math.max(...words.map((p) => p.from.y + p.h / 2))];
  const [x, y] = [part(left, width), part(top, height)];
  return { x, y, w: part(right, width) - x, h: part(bottom, height) - y };
}

/** Delivery, fuel, taxes and discounts. They stand under the goods, one to a line. */
function readCharges(all: Piece[], sums: Map<Piece, Sum>, last: number | null, not: Set<Piece>, size: { width: number; height: number }): Omit<ReadLine, 'page'>[] {
  const h = median(all.map((p) => p.h));
  return group(all.filter((p) => p.row > (last ?? -Infinity) + 0.6 * h && !not.has(p)), 0.4 * h).flatMap((line) => {
    const words = [...line].sort((a, b) => a.x - b.x);
    const text = lettersOf(words);
    const sum = words.flatMap((p) => sums.get(p) ?? []).at(-1);
    if (!sum?.value || !(EMPTIES.test(text) || (CHARGE.test(text) && !NOT_GOODS.test(text)))) return [];
    const minus = OFF.test(text) && sum.value > 0 ? '-' : '';
    const name = words.filter((p) => !sums.has(p)).map((p) => p.t).join(' ').replace(/[\s:$]+$/, '');
    return [{ kind: 'charge' as const, code: null, name, size: null, barcode: null, qty: null, unit: null, unitPrice: null, amount: `${minus}${sum.text}`, out: false, unsure: [], area: areaOf(words, size) }];
  });
}

const COMPANY = /\b(?:INC|CORP|LLC|LTD|CO|COMPANY|TRADING|FOODS?|IMPORTS?|WHOLESALE|DISTRIBUTORS?)\b\.?/i;

/** The first name of a company on the page. The sender stands above the one it is sent to. */
const printedName = (flat: Straight[]): string | null => {
  const name = [...flat].sort((a, b) => a.row - b.row).find((w) => COMPANY.test(w.t) && !/\b(?:TO|FOR)\b\s*:?/i.test(w.t) && lettersIn(w.t) >= 5);
  return name?.t.normalize('NFKC').trim() ?? null;
};

/** One invoice out of its photos. The lines follow the page numbers on the paper; `page` stays the place in `pages`. */
export function mergePages(pages: ReadPage[]): ReadInvoice {
  const inOrder = pages.map((page, i) => ({ ...page, i })).sort((a, b) => (a.pageNo ?? a.i + 1) - (b.pageNo ?? b.i + 1) || a.i - b.i);
  const first = <K extends keyof ReadPage>(key: K): ReadPage[K] => inOrder.find((p) => p[key] !== null)?.[key] ?? (null as ReadPage[K]);
  const pageCount = first('pageCount');
  const lines = inOrder.flatMap((p) => p.lines.map((line) => ({ ...line, page: p.i + 1 })));
  const end = inOrder.findLast((p) => p.total !== null);
  const have = new Set(inOrder.map((p) => p.pageNo));
  // Without a number on every page nobody can say which one is missing.
  const numbered = inOrder.length > 0 && !have.has(null);
  return {
    supplierId: first('supplierId'),
    supplier: first('supplierId') ? null : first('supplier'),
    number: first('number'),
    date: first('date'),
    pageCount,
    missingPages: pageCount && numbered ? Array.from({ length: pageCount }, (_, i) => i + 1).filter((n) => !have.has(n)) : [],
    total: end ? pickTotal([...(end.totals ?? []), end.total!], lines) : null,
    layout: first('layout'),
    lines,
  };
}
