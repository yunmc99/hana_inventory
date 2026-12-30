import type { Word } from './invoice';

export type Straight = Word & { row: number };

/**
 * Gives every word the height its line would have on a flat page. Paper on a table bends, and a photo leans,
 * so words of one line can lie further apart than two lines do. Long words say which way the paper runs where they
 * are; one smooth curve through all of them leads each word back to the middle of the page.
 */
export function straighten(words: Word[]): Straight[] {
  if (!words.length) return [];
  const size = Math.max(...words.map((w) => Math.max(w.x, w.y))) || 1;
  const slope = slopes(words, size);
  const middle = median(words.map((w) => w.x));
  return words.map((word) => {
    const steps = Math.max(1, Math.ceil(Math.abs(word.x - middle) / (size / 80)));
    const step = (middle - word.x) / steps;
    let [x, row] = [word.x, word.y];
    for (let i = 0; i < steps; i++) {
      row += slope(x + step / 2, row) * step;
      x += step;
    }
    return { ...word, row };
  });
}

/** How steeply the lines run at any point. */
function slopes(words: Word[], size: number): (x: number, y: number) => number {
  const usual = Math.tan(median(words.map((w) => w.tilt)));
  // A short word leans whichever way its letters happen to end.
  let points = words
    .filter((w) => w.w > 3 * w.h)
    .map((w) => ({ x: w.x / size, y: w.y / size, is: Math.tan(w.tilt), weight: w.w }))
    .filter((p) => Math.abs(p.is - usual) < 0.12);
  if (points.length < 12) return () => usual;
  const at = surface(points, 0.012);
  return (x, y) => at(x / size, y / size);
}

interface Point {
  x: number;
  y: number;
  is: number;
  weight: number;
}

const terms = (x: number, y: number) => [1, x, y, x * y, x * x, y * y];

/** One smooth surface through all the points. Those further off than most, and than `loose`, do not count. */
function surface(points: Point[], loose: number): (x: number, y: number) => number {
  let kept = points;
  let factors: number[] = [];
  const at = (x: number, y: number) => terms(x, y).reduce((sum, term, i) => sum + term * factors[i]!, 0);
  for (let round = 0; round < 4 && kept.length >= 12; round++) {
    factors = fit(kept);
    const off = kept.map((p) => Math.abs(at(p.x, p.y) - p.is));
    const limit = Math.max(loose, 2.5 * median(off));
    kept = kept.filter((_, i) => off[i]! < limit);
  }
  return at;
}

/** Weighted least squares. The last addition keeps it sane when all points stand in one place. */
function fit(points: Point[]): number[] {
  const n = 6;
  const m = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  const total = points.reduce((sum, p) => sum + p.weight, 0);
  for (const p of points) {
    const t = terms(p.x, p.y);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) m[i]![j]! += (t[i]! * t[j]! * p.weight) / total;
      m[i]![n]! += (t[i]! * p.is * p.weight) / total;
    }
  }
  for (let i = 1; i < n; i++) m[i]![i]! += 1e-6;
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r]![i]!) > Math.abs(m[pivot]![i]!)) pivot = r;
    [m[i], m[pivot]] = [m[pivot]!, m[i]!];
    for (let r = 0; r < n; r++) {
      if (r === i || !m[i]![i]) continue;
      const times = m[r]![i]! / m[i]![i]!;
      for (let c = i; c <= n; c++) m[r]![c]! -= times * m[i]![c]!;
    }
  }
  return m.map((row, i) => (row[i] ? row[n]! / row[i]! : 0));
}

export function median(numbers: number[]): number {
  if (!numbers.length) return 0;
  const sorted = [...numbers].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

/** One word of a line. Words that stand close together come as one from the reader, so their places are worked out. */
export interface Piece {
  t: string;
  left: number;
  right: number;
  /** The middle. */
  x: number;
  row: number;
  h: number;
  from: Straight;
}

export function pieces(words: Straight[]): Piece[] {
  return words.flatMap((from) => {
    const text = from.t.normalize('NFKC');
    const start = from.x - from.w / 2;
    const letter = from.w / Math.max(text.length, 1);
    return [...text.matchAll(/\S+/g)].map((m) => {
      const [left, right] = [start + m.index * letter, start + (m.index + m[0].length) * letter];
      return { t: m[0], left, right, x: (left + right) / 2, row: from.row, h: from.h, from };
    });
  });
}

/**
 * Moves the lines of a table onto the codes that begin them. Near the edges paper bends more than its words tell, so
 * the prices of the lowest lines can end up beside the wrong code. The lines that already fit show how the rest runs on.
 */
export function settle(all: Piece[], codes: Piece[], inLines: Piece[]): void {
  const rows = codes.map((c) => c.row).sort((a, b) => a - b);
  const apart = median(rows.slice(1).map((row, i) => row - rows[i]!));
  if (rows.length < 5 || !apart) return;
  const size = Math.max(...all.map((p) => Math.max(p.right, p.row)));
  for (let round = 0; round < 6; round++) {
    const points: Point[] = codes.map((c) => ({ x: c.x / size, y: c.row / size, is: 0, weight: 1 }));
    for (const p of inLines) {
      const off = rows.reduce((least, row) => (Math.abs(p.row - row) < Math.abs(least) ? p.row - row : least), Infinity);
      if (Math.abs(off) < 0.3 * apart) points.push({ x: p.x / size, y: (p.row - off) / size, is: off, weight: 1 });
    }
    if (points.length < codes.length + 12) return;
    const off = surface(points, 0.06 * apart);
    const own = new Set(codes);
    for (const p of all) if (!own.has(p)) p.row -= off(p.x / size, p.row / size);
  }
}
