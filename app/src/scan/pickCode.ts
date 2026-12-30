export type Point = { x: number; y: number };
export type Seen = { data: string; corners: Point[] };

/** Of several barcodes in sight, the person means the one nearest to the middle. */
export function pickCode(found: Seen[], view: { width: number; height: number }): Seen | null {
  const far = ({ corners }: Seen) => {
    if (!corners.length) return Infinity;
    const mid = (axis: 'x' | 'y') => corners.reduce((sum, p) => sum + p[axis], 0) / corners.length;
    return Math.hypot(mid('x') - view.width / 2, mid('y') - view.height / 2);
  };
  return found.reduce<Seen | null>((best, one) => (!best || far(one) < far(best) ? one : best), null);
}

type Raw = { cornerPoints: Point[]; bounds: { origin: Point; size: { width: number; height: number } } };

/** Some phones send only a box, and some send nothing, for some kinds of barcode. */
export function cornersOf({ cornerPoints, bounds: { origin, size } }: Raw): Point[] {
  if (cornerPoints.length) return cornerPoints;
  if (!size.width || !size.height) return [];
  const [left, top, right, bottom] = [origin.x, origin.y, origin.x + size.width, origin.y + size.height];
  return [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
}

/** iPhones and Android phones list the corners in different orders. Going around the middle always draws a clean box. */
export function outline(corners: Point[]): Point[] {
  const x = corners.reduce((sum, p) => sum + p.x, 0) / corners.length;
  const y = corners.reduce((sum, p) => sum + p.y, 0) / corners.length;
  return [...corners].sort((a, b) => Math.atan2(a.y - y, a.x - x) - Math.atan2(b.y - y, b.x - x));
}

const GONE = 1500;

/** The product just scanned is often still in front of the camera. It has to leave the picture before it counts again. */
export const isLeftover = (code: string, last: { code: string; seen: number } | null, now: number) => last?.code === code && now - last.seen < GONE;
