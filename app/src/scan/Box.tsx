import { StyleSheet } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { color } from '../ui/theme';
import type { Point } from './pickCode';

/** Drawn around the barcode that was read. */
export const Box = ({ corners, view }: { corners: Point[]; view: { width: number; height: number } }) =>
  corners.length > 0 && (
    <Svg width={view.width} height={view.height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Polygon points={corners.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={color.yellow} strokeWidth={6} strokeLinejoin="round" />
    </Svg>
  );
