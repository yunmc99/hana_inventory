import type { Unit } from './invoice';

/** A sum of money as it is printed, without signs and commas: "$1,234.50" is "1234.50" and "(36.00)" is "-36.00". */
export function printedMoney(text: string): string | null {
  const m = /^[^\w(-]{0,2}([(-]?)[^\w]?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2,4})|[,:](\d{2}))(\)|-|CR)?[^\w]{0,2}$/i.exec(text.replace(/[\s$]/g, ''));
  if (!m) return null;
  const minus = m[1] === '-' || (m[1] === '(' && m[5] === ')') || m[5] === '-' || m[5]?.toUpperCase() === 'CR';
  return `${minus ? '-' : ''}${m[2]!.replace(/,/g, '')}.${m[3] ?? m[4]}`;
}

const UNITS: [Unit, RegExp][] = [
  ['box', /^(?:CS|CASES?|C\/S|CTN|CARTON|BX|BOX(?:ES)?)$/],
  ['each', /^(?:EA|EACH|PCS?|PIECES?|BTL|BOTTLE|BAG|PK|PKG|PACK)$/],
  ['lb', /^(?:LBS?|#)$/],
];

export const printedUnit = (text: string): Unit | null => {
  const word = text.toUpperCase().replace(/[^A-Z#/]/g, '');
  return word.length === text.replace(/[.,:]/g, '').length ? (UNITS.find(([, words]) => words.test(word))?.[0] ?? null) : null;
};

export interface Count {
  text: string;
  value: number;
  unit: Unit | null;
}

/** "3", "10.00", "-1", "12.35" and "5CS". */
export function printedCount(text: string): Count | null {
  const m = /^(-?)(\d{1,4})(?:\.(\d{1,3}))?([A-Z#/]+)?$/i.exec(text.replace(/[^\w.#/-]/g, ''));
  if (!m) return null;
  const unit = m[4] ? printedUnit(m[4]) : null;
  if (m[4] && !unit) return null;
  const part = Number(m[3] ?? 0) ? `.${m[3]}` : '';
  const count = `${m[1]}${Number(m[2])}${part}`;
  return { text: count, value: Number(count), unit };
}

/** The one letter codes are compared by: a photo makes the letters of one group look the same. */
const TWINS: Record<string, string> = { O: '0', Q: '0', D: '0', I: '1', L: '1', S: '5', B: '8', Z: '2' };
export const foldCode = (code: string): string => code.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/[OQDILSBZ]/g, (c) => TWINS[c]!);

const AMOUNT = '(?:FL\\.?\\s*OZ|OZ|LBS?|KG|GRS?|G|ML|L|FZ|Z|CT|PCS?|P|PK|SHT|#)';
const NUMBER = '\\d+(?:\\.\\d+)?';
const PARTS = new RegExp(`(?<!\\d|\\d\\.)${NUMBER}\\s*${AMOUNT}?(?:\\s*[/X]\\s*${NUMBER}\\s*${AMOUNT}?)+(?![A-Z\\d]|\\.\\d)`, 'i');
const SINGLE = new RegExp(`(?<![\\w./])${NUMBER}\\s*${AMOUNT}(?![A-Z\\d])`, 'i');

/** Small letters on a photo: "1b" is lb, and "0z" and "02" after a decimal are oz. */
const mendUnits = (text: string) => text.replace(/(\d)\s*[1I]b\b/gi, '$1lb').replace(/(\.\d+)02(?=\/|$)/g, '$1oz').replace(/(\.\d+|\s)0z\b/gi, '$1oz');

/** The size inside a text, such as "20/75G". `parts` says that it tells how many are in a case. `at` is where it began. */
export function printedSize(text: string): { size: string; parts: boolean; at: number } | null {
  const mended = mendUnits(text);
  const m = PARTS.exec(mended) ?? SINGLE.exec(mended);
  return m && { size: m[0].replace(/\s+/g, ' ').trim(), parts: /[/X]/i.test(m[0]), at: m.index };
}
