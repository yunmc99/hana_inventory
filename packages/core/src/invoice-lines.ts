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
    .filter((w) => w.w > 3.5 * w.h)
    .map((w) => ({ x: w.x / size, y: w.y / size, slope: Math.tan(w.tilt), weight: w.w }))
    .filter((p) => Math.abs(p.slope - usual) < 0.12);
  if (points.length < 12) return () => usual;
  let curve: number[] = [];
  const at = (x: number, y: number) => terms(x, y).reduce((sum, term, i) => sum + term * curve[i]!, 0);
  for (let round = 0; round < 4; round++) {
    curve = fit(points);
    const off = points.map((p) => Math.abs(at(p.x, p.y) - p.slope));
    const limit = Math.max(0.012, 2.5 * median(off));
    const kept = points.filter((_, i) => off[i]! < limit);
    if (kept.length < 12) break;
    points = kept;
  }
  return (x, y) => at(x / size, y / size);
}

const terms = (x: number, y: number) => [1, x, y, x * y, x * x, y * y];

/** Weighted least squares. The last addition keeps it sane when all words stand in one place. */
function fit(points: { x: number; y: number; slope: number; weight: number }[]): number[] {
  const n = 6;
  const m = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  const total = points.reduce((sum, p) => sum + p.weight, 0);
  for (const p of points) {
    const t = terms(p.x, p.y);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) m[i]![j]! += (t[i]! * t[j]! * p.weight) / total;
      m[i]![n]! += (t[i]! * p.slope * p.weight) / total;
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
