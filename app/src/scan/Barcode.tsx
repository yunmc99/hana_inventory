import Svg, { Path } from 'react-native-svg';

/** Bar and gap widths, only to look like a barcode. The number is always written next to it. */
const WIDTHS = [2, 1, 1, 3, 2, 1, 4, 1, 1, 2, 3, 1, 1, 1, 2, 3, 1, 2, 1, 1, 4, 2, 1, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 2, 1, 1];
const TOTAL = WIDTHS.reduce((a, b) => a + b, 0);
const BARS = WIDTHS.reduce<{ x: number; path: string }>(({ x, path }, w, i) => ({ x: x + w, path: i % 2 ? path : `${path}M${x} 0h${w}v10h-${w}z` }), { x: 0, path: '' }).path;

export const Barcode = ({ tint, width, height }: { tint: string; width: number; height: number }) => (
  <Svg width={width} height={height} viewBox={`0 0 ${TOTAL} 10`} preserveAspectRatio="none" aria-hidden>
    <Path d={BARS} fill={tint} />
  </Svg>
);
