import type { Art } from '@hana/core';
import { memo } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { DRAWINGS } from './drawings';
import { rotateHue, toneOf } from './tone';

const TAGS = { path: Path, rect: Rect, circle: Circle, ellipse: Ellipse };

type Props = { art: Art | 'plus'; /** Gives each product its own colour. */ id?: string; width: number; style?: StyleProp<ViewStyle> };

export const ProductArt = memo(function ProductArt({ art, id, width, style }: Props) {
  const turn = id && art !== 'plus' ? toneOf(art, id) : 0;
  return (
    <Svg width={width} height={width * 1.2} viewBox="0 0 80 96" fill="none" style={style} aria-hidden>
      {DRAWINGS[art].map(([tag, { fill, stroke, ...shape }], i) => {
        const Tag = TAGS[tag] as typeof Path;
        return <Tag key={i} {...shape} {...(fill && { fill: rotateHue(String(fill), turn) })} {...(stroke && { stroke: rotateHue(String(stroke), turn) })} />;
      })}
    </Svg>
  );
});
