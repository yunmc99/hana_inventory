import type { Piece, Straight } from './invoice-lines';
import { printedMoney } from './invoice-numbers';
import { toMoney } from './money';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** "12/22/2026", "22-Dec-26" and "Dec 22, 2026" as YYYY-MM-DD. American invoices put the month first. */
export function printedDate(text: string): string | null {
  const t = text.toUpperCase();
  let y: string, m: number, d: number;
  let found = /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2}|\d{2}(?!\d))/.exec(t);
  if (found) [y, m, d] = [found[3]!, Number(found[1]), Number(found[2])];
  else if ((found = /(?<!\d)(20\d{2})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/.exec(t))) [y, m, d] = [found[1]!, Number(found[2]), Number(found[3])];
  else if ((found = /(?<!\d)(\d{1,2})[\s-]*([A-Z]{3})[A-Z]*[\s,-]*(20\d{2}|\d{2})(?!\d)/.exec(t))) [y, m, d] = [found[3]!, MONTHS.indexOf(found[2]!) + 1, Number(found[1])];
  else if ((found = /([A-Z]{3})[A-Z]*\.?\s*(\d{1,2})[\s,]+(20\d{2})(?!\d)/.exec(t))) [y, m, d] = [found[3]!, MONTHS.indexOf(found[1]!) + 1, Number(found[2])];
  else return null;
  const date = `${y.length === 2 ? `20${y}` : y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const real = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(real.getTime()) && real.toISOString().startsWith(date) ? date : null;
}

const invoiceNumber = (text: string): string | null => {
  const m = /(?<![\w/])[A-Z]{0,4}-?\d[\dA-Z-]{2,}(?![\w/.])/i.exec(text);
  return m && (m[0].match(/\d/g) ?? []).length >= 4 && !printedDate(m[0]) ? m[0] : null;
};

function pageOf(text: string): [number, number] | null {
  // The o of "of" is often read as a zero: "10f4" is page 1 of 4.
  const m = /(?<![\d/.])(\d{1,2}?)\s*(?:[O0]F|\/)\s*(\d{1,2})(?![\d/.])/i.exec(text);
  const [no, count] = [Number(m?.[1]), Number(m?.[2])];
  return no >= 1 && no <= count ? [no, count] : null;
}

const textOf = (word: Straight) => word.t.normalize('NFKC');

/** Looks for a value in the title's own words, then to its right up to the next title, then right below it. */
function valueOf<T>(title: RegExp, words: Straight[], read: (text: string) => T | null): T | null {
  for (const word of words) {
    const m = title.exec(textOf(word));
    if (!m) continue;
    const [left, right, h] = [word.x - word.w / 2, word.x + word.w / 2, word.h];
    const inLine = words.filter((w) => Math.abs(w.row - word.row) < 0.6 * h && w.x > word.x && w.x - w.w / 2 < right + 12 * h).sort((a, b) => a.x - b.x);
    const nextTitle = inLine.findIndex((w) => read(textOf(w)) === null && /[a-z]{4,}/i.test(w.t));
    const below = words
      .filter((w) => w.row - word.row >= 0.6 * h && w.row - word.row < 3.2 * h && w.x - w.w / 2 < right + h && w.x + w.w / 2 > left - h)
      .sort((a, b) => a.row - b.row);
    const texts = [textOf(word).slice(m.index + m[0].length), ...[...(nextTitle < 0 ? inLine : inLine.slice(0, nextTitle)), ...below].map(textOf)];
    for (const text of texts) {
      const value = read(text);
      if (value !== null) return value;
    }
  }
  return null;
}

/** The parts of an invoice around its table. Whatever is not clearly there stays null. */
export function readHead(words: Straight[], pieces: Piece[], lastRow: number | null) {
  const upper = words.filter((w) => lastRow === null || w.row < lastRow);
  const first = <T>(titles: RegExp[], read: (text: string) => T | null): T | null => {
    for (const title of titles) {
      const value = valueOf(title, upper, read);
      if (value !== null) return value;
    }
    return null;
  };
  const page = first([/\bP[AE]GE(?:\s*NO)?(?![A-Z])\s*[.:]*/i], pageOf);
  return {
    number: first([/INVOICE\s*(?:NO|NUMBER|NUM|#)\s*[.:#]*/i, /INVOICE\s*:/i], invoiceNumber),
    date: first([/(?:INVOICE|DOCUMENT|DOC)\s*DATE\s*:?/i, /(?<!(?:DUE|SHIP|ORDER|PRINT|DELIVERY|SHIPPING)\s*)DATE(?!\s*\w)\s*:?/i, /(?:DELIVERY|SHIP|SHIPPING)\s*DATE\s*:?/i], printedDate),
    pageNo: page?.[0] ?? null,
    pageCount: page?.[1] ?? null,
    totals: readTotals(pieces, lastRow),
  };
}

const TOTAL = [/(?:GRAND|INVOICE|NET)TOTAL|TOTAL(?:DUE|AMOUNTDUE)|AMOUNTDUE|BALANCEDUE|PAYTHISAMOUNT/, /(?<!SUB)TOTAL/];

/** Every total under the table, the likeliest first: the sums to the right of the word, in its line. The last one on the paper counts most. */
function readTotals(all: Piece[], lastRow: number | null): string[] {
  const below = all.filter((p) => lastRow === null || p.row > lastRow);
  const totals = TOTAL.flatMap((title) =>
    below
      .map((p) => ({ p, line: below.filter((o) => Math.abs(o.row - p.row) < 0.5 * p.h).sort((a, b) => a.x - b.x) }))
      .filter(({ p, line }) => /TOTAL|DUE|PAY/i.test(p.t) && title.test(line.map((o) => o.t).join('').toUpperCase().replace(/[^A-Z]/g, '')))
      .sort((a, b) => b.p.row - a.p.row)
      .flatMap(({ p, line }) => line.filter((o) => o.left >= p.left).map((o) => printedMoney(o.t)).find((m) => m !== null) ?? []),
  );
  // Nothing is left to pay on a paid invoice, but that is not what it costs.
  const zero = (sum: string) => !toMoney(sum);
  return [...new Set([...totals.filter((t) => !zero(t)), ...totals.filter(zero)])];
}
