/** A box that may lean. The point is its middle; `tilt` is in radians, within 45 degrees of level. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  tilt: number;
}

type Point = [x: number, y: number];

const turn = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function hull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (side: Point[]) => {
    const kept: Point[] = [];
    for (const p of side) {
      while (kept.length > 1 && turn(kept.at(-2)!, kept.at(-1)!, p) <= 0) kept.pop();
      kept.push(p);
    }
    kept.pop();
    return kept;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** The smallest box that holds every point. One side of it always lies along the outline. */
export function boxOf(points: Point[]): Box | null {
  const outline = hull(points);
  if (outline.length < 3) return null;
  let best: { area: number; box: Box } | null = null;
  outline.forEach((from, i) => {
    const to = outline[(i + 1) % outline.length]!;
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const [cos, sin] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, y] of outline) {
      const along = x * cos + y * sin;
      const across = y * cos - x * sin;
      left = Math.min(left, along);
      right = Math.max(right, along);
      top = Math.min(top, across);
      bottom = Math.max(bottom, across);
    }
    const [w, h] = [right - left, bottom - top];
    if (best && w * h >= best.area) return;
    const [along, across] = [(left + right) / 2, (top + bottom) / 2];
    best = { area: w * h, box: level({ x: along * cos - across * sin, y: along * sin + across * cos, w, h, tilt: Math.atan2(sin, cos) }) };
  });
  return best!.box;
}

/** The same box, described from the side that is closest to level. */
function level({ x, y, w, h, tilt }: Box): Box {
  const quarters = Math.round(tilt / (Math.PI / 2));
  const rest = tilt - (quarters * Math.PI) / 2;
  return quarters % 2 ? { x, y, w: h, h: w, tilt: rest } : { x, y, w, h, tilt: rest };
}
