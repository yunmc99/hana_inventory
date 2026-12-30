import { StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { color } from './theme';

/** The shadow that the shelf above throws. */
export const Shade = ({ height = 18 }: { height?: number }) => (
  <Svg width="100%" height={height} style={{ ...StyleSheet.absoluteFill, bottom: undefined, height }}>
    <Defs>
      <LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor={color.shade} />
        <Stop offset="1" stopColor={color.air} />
      </LinearGradient>
    </Defs>
    <Rect width="100%" height={height} fill="url(#shade)" />
  </Svg>
);
