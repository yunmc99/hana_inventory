import { foldCode } from './invoice-numbers';
import type { Money } from './money';
import { overlap, pairs } from './text';
import { parsePerBox, sameSize, sizeKey } from './units';

/** A line of an invoice whose code we do not know. */
export interface AlikeLine {
  code: string | null;
  name: string;
  size: string | null;
  /** From `barcodeKey`. */
  barcode: string | null;
  eachPrice: Money | null;
  /** Every code of the same invoice. */
  codesOnPaper: string[];
}

/** A product that the line may be about. */
export interface AlikeProduct {
  id: string;
  /** Its own name and what every company calls it. */
  names: string[];
  size: string;
  /** From `barcodeKey`. */
  barcodes: string[];
  /** What the company of the invoice sells it as. */
  codes: string[];
  /** The last price of one piece, from every company. */
  eachPrices: Money[];
  /** How many a case holds, from every company. */
  perBox: number[];
  /** Ordered from this company, and not on the invoice as far as we know. */
  ordered: boolean;
}

export interface Alike {
  id: string;
  /** What gave it away. */
  why: 'barcode' | 'code' | 'name';
  sizeDiffers: boolean;
}

// Weighed on 1,573 items of seven real companies. A new code: the right product is first for 159 of 166 lines. Another
// company's product: among the five for nine of ten.
const ENOUGH = 0.5;
const MOST = 5;

/** The products a line may be about, the likeliest first. A person decides. */
export function rankAlike(line: AlikeLine, products: AlikeProduct[]): Alike[] {
  const paper = new Set(line.codesOnPaper.map(foldCode));
  const mine = line.code && foldCode(line.code);
  const names = known(products);
  const read = pairs(line.name);
  return products
    .map((p) => {
      const sizeDiffers = !sameSize(line.size ?? '', p.size);
      if (line.barcode && p.barcodes.some((b) => sameGoods(line.barcode!, b))) return { id: p.id, why: 'barcode' as const, sizeDiffers, score: 9 };
      const codes = p.codes.map(foldCode);
      // The company printed this one somewhere else on the same invoice.
      if (codes.some((code) => code !== mine && paper.has(code))) return null;
      const name = Math.max(0, ...names.get(p)!.map((n) => overlap(read, n)));
      const near = !!mine && codes.some((code) => oneApart(code, mine));
      const price = p.eachPrices.length && line.eachPrice ? Math.min(...p.eachPrices.map((each) => apart(each, line.eachPrice!))) : null;
      const sameBox = p.perBox.includes(parsePerBox(line.size ?? '') ?? 0);
      const score =
        name +
        (near ? 0.3 : 0) -
        // A company seldom has two codes for one product.
        (codes.length && !near ? 0.1 : 0) +
        (sizeDiffers ? -0.3 : sizeKey(line.size ?? '') && sizeKey(p.size) ? 0.15 : 0) +
        (sameBox ? 0.1 : 0) +
        (p.ordered ? 0.15 : 0) +
        (price === null ? 0 : price < 1.3 ? 0.1 : price > 2 ? -0.1 : 0);
      return name >= 0.3 && score >= ENOUGH ? { id: p.id, why: near ? ('code' as const) : ('name' as const), sizeDiffers, score } : null;
    })
    .filter((p) => p !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, MOST)
    .map(({ id, why, sizeDiffers }) => ({ id, why, sizeDiffers }));
}

const seen = new WeakMap<AlikeProduct[], Map<AlikeProduct, ReturnType<typeof pairs>[]>>();

/** The names in pairs of letters. One invoice asks about the same products many times. */
function known(products: AlikeProduct[]) {
  const names = seen.get(products) ?? new Map(products.map((p) => [p, p.names.map(pairs)]));
  seen.set(products, names);
  return names;
}

/** The barcode of a case and the one of the piece inside differ only in the first and the last digit. */
const sameGoods = (a: string, b: string) => a === b || (/^\d{14}$/.test(a) && /^\d{14}$/.test(b) && a.slice(1, 13) === b.slice(1, 13));

const apart = (a: Money, b: Money) => (a > 0 && b > 0 ? Math.max(a, b) / Math.min(a, b) : 1);

/** Whether two codes are the same but for one letter that was changed, added or left out. */
function oneApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x === y || x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1);
}
