import type { Art } from '@hana/core';

/** Packages come in every colour, but a fish or a pear in blue looks wrong. */
const TINTED = new Set<string>(['bag', 'box', 'pot', 'can', 'yakult', 'snack', 'pie', 'pepero', 'candy', 'ramen', 'udon', 'mandu', 'icebar', 'curry', 'rice', 'sack'] satisfies Art[]);
const TURNS = [0, 24, 90, 150, 200, 260, 320];

/** The colour turn, in degrees, that a product always gets, so neighbours on a shelf look different. */
export function toneOf(art: Art, id: string): number {
  if (!TINTED.has(art)) return 0;
  let n = 7;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return TURNS[n % TURNS.length]!;
}

const cache = new Map<string, string>();

/** The same turn as CSS `hue-rotate`, done on the colour itself because phones have no such filter. */
export function rotateHue(color: string, degrees: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  const key = color + degrees;
  const known = cache.get(key);
  if (known) return known;
  const a = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as [number, number, number];
  const rows = [
    [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928],
    [0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283],
    [0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072],
  ] as const;
  const out = '#' + rows.map(([x, y, z]) => Math.round(Math.min(255, Math.max(0, x * r + y * g + z * b))).toString(16).padStart(2, '0')).join('');
  cache.set(key, out);
  return out;
}
