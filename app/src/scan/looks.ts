import type { Point } from './pickCode';

type Size = { width: number; height: number };
type Part = Size & Point;

/** The part of the camera's picture that is on the screen. The picture fills the screen, so two of its sides are cut off. */
export function cover(picture: Size, screen: Size): Part {
  const scale = Math.max(screen.width / picture.width, screen.height / picture.height);
  const [width, height] = [screen.width / scale, screen.height / scale];
  return { x: (picture.width - width) / 2, y: (picture.height - height) / 2, width, height };
}

/** What to look at: `size` of the picture around its middle, turned by `angle`. `place` tells where a point of the look is on the part. */
export type Look = Size & { angle: number; size: Size; place: (p: Point) => Point };

/** Bars are found along straight lines, so goods that lie at an angle are only seen after turning the picture. Half a right angle is enough for all of them. */
export function looks(part: Part): [straight: Look, turned: Look] {
  const look = (size: Size, width: number, height: number, angle: number): Look => ({
    width,
    height,
    angle,
    size,
    place: ({ x, y }) => {
      const [dx, dy, cos, sin] = [x - width / 2, y - height / 2, Math.cos(angle), Math.sin(angle)];
      return { x: part.width / 2 + dx * cos + dy * sin, y: part.height / 2 + dy * cos - dx * sin };
    },
  });
  // Turning all of a long picture would take twice as long to read.
  const side = Math.min(part.width, part.height);
  const wide = Math.round(side * Math.SQRT2);
  return [look(part, Math.round(part.width), Math.round(part.height), 0), look({ width: side, height: side }, wide, wide, Math.PI / 4)];
}
