export const MAX_COUNT = 999_999;

/** Splits "4X10X3.52 OZ" or "10/240g(8.46oz)" into its parts. */
function parts(size: string): string[] {
  return size
    .replace(/(?<!\/\s*)\([^)]*\)/g, '') // a bracket after a slash is the size itself: 10/(140G*3)
    .replace(/(\d)\s*[xX×]\s*(?=\d)/g, '$1/')
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);
}

const wholeNumber = (part: string | undefined) => (part && /^\d+$/.test(part) ? Number(part) : null);

/** The number of pieces in a case, and what is left of the text about one piece. */
function split(size: string): { perBox: number | null; piece: string[] } {
  const all = parts(size);
  if (all.length < 2 || !/\d/.test(all[1]!)) return { perBox: null, piece: all }; // "75g", "1/LB"
  const first = wholeNumber(all[0]);
  if (first === null) {
    const last = wholeNumber(all.at(-1)); // "12.5oz/12"
    return { perBox: last, piece: last === null ? all : all.slice(0, -1) };
  }
  const second = first === 1 && all.length >= 3 ? wholeNumber(all[1]) : null; // "1/6/75G"
  return second === null ? { perBox: first || null, piece: all.slice(1) } : { perBox: second, piece: all.slice(2) };
}

/** How many pieces one case holds, read from a supplier's size text such as "24/125g". */
export const parsePerBox = (size: string): number | null => {
  const { perBox } = split(size);
  return perBox !== null && perBox <= MOST_IN_A_BOX ? perBox : null; // "10502/8" was "10.5oz/8"
};
const MOST_IN_A_BOX = 1000;

/** The same, and one for goods that come as they are, such as a bag of "15 LB". */
export const likelyPerBox = (size: string): number | null => parsePerBox(size) ?? (/^\s*\d+(?:\.\d+)?\s*(?:lbs?|kg|gr?|oz|ml|l|#)(?![a-z])/i.test(size) && !size.includes('/') ? 1 : null);

const NICE: Record<string, string> = { gr: 'g', grs: 'g', lbs: 'lb', l: 'L', z: 'oz', '#': 'lb', fz: 'fl oz', floz: 'fl oz' };

/** The size as it goes with a product name: "8/4/4.37oZ" is a case of eight, so one piece is "4.37oz x 4". */
export function pieceSize(size: string): string {
  const { perBox, piece } = split(size);
  if (!perBox && piece.length !== 1) return size.trim();
  const nice = piece.map((part) => {
    if (/^\d+$/.test(part)) return `${part}개입`;
    const m = /^\(?(\d+(?:\.\d+)?)\s*([a-z#]+(?:\s*oz)?)(?:\s*\*\s*(\d+)\)|\.|(?<!\(.*)\(.*)?$/i.exec(part);
    if (!m) return part;
    const unit = m[2]!.toLowerCase().replace(/\s/g, '');
    if (/^(?:pc|pcs|p|ct|ea)$/.test(unit)) return `${Number(m[1])}개입`;
    const one = `${Number(m[1])}${NICE[unit] ?? unit}`;
    return m[3] ? `${one} x ${m[3]}` : one;
  });
  const last = nice.pop() ?? '';
  return [last, ...nice.map((n) => n.replace(/개입$/, ''))].join(' x ');
}

interface Amount {
  value: number;
  unit: 'g' | 'ml' | 'oz' | 'lb' | 'floz';
}

const UNITS: Record<string, [Amount['unit'], number]> = {
  g: ['g', 1],
  gr: ['g', 1],
  kg: ['g', 1000],
  ml: ['ml', 1],
  l: ['ml', 1000],
  oz: ['oz', 1],
  z: ['oz', 1],
  lb: ['lb', 1],
  '#': ['lb', 1],
  floz: ['floz', 1],
  fz: ['floz', 1],
  gal: ['floz', 128],
};

function amount(size: string): Amount | null {
  for (const part of parts(size).reverse()) {
    const m = /(\d+(?:\.\d+)?)\s*(fl\s*oz|kg|gr|g|ml|l|oz|fz|z|lb|gal|#)(?![a-z])/i.exec(part);
    if (!m) continue;
    const [unit, times] = UNITS[m[2]!.toLowerCase().replace(/\s/g, '')]!;
    return { value: Math.round(Number(m[1]) * times * 100) / 100, unit };
  }
  return null;
}

/** The amount in one piece, such as `120g`. */
export function sizeKey(size: string): string | null {
  const a = amount(size);
  return a && `${a.value}${a.unit}`;
}

/** False only when both sizes are known and clearly differ, even across g and oz. */
export function sameSize(a: string, b: string): boolean {
  const [x, y] = [amount(a), amount(b)];
  if (!x || !y) return true;
  if (x.unit === y.unit) return near(x.value, y.value, 0.005);
  const [p, q] = [metric(x), metric(y)];
  return near(p, q, 0.04);
}

const METRIC = { g: 1, ml: 1, oz: 28.35, lb: 453.6, floz: 29.57 };
const metric = (a: Amount) => a.value * METRIC[a.unit];
const near = (a: number, b: number, within: number) => Math.abs(a - b) <= Math.max(a, b) * within;

/** What someone typed into a count box. Commas are fine; anything but a whole number 0 to 999,999 is null. */
export function parseCount(text: string): number | null {
  const digits = text.replace(/[\s,]/g, '');
  if (!/^\d{1,9}$/.test(digits)) return null;
  const n = Number(digits);
  return n <= MAX_COUNT ? n : null;
}

export const countText = (n: number): string => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** "22박스 8개". Only pieces when the case size is unknown or the count is under one case. */
export function boxText(n: number, perBox: number | null): string {
  if (!perBox || perBox < 2 || n < perBox) return `${countText(n)}개`;
  const rest = n % perBox;
  const boxes = `${countText(Math.floor(n / perBox))}박스`;
  return rest ? `${boxes} ${rest}개` : boxes;
}
