import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { color, face } from '../ui/theme';

const [WORDS, PRICES] = ['#B4C4CC', '#5D727C'];

type LinesProps = { x: number; right: number; y: number; step: number; widths: number[]; h: number; price: number };
const Lines = ({ x, right, y, step, widths, h, price }: LinesProps) =>
  widths.map((w, i) => (
    <G key={i}>
      <Rect x={x} y={y + i * step} width={w} height={h} rx={h / 2} fill={WORDS} />
      <Rect x={right - price} y={y + i * step} width={price} height={h} rx={h / 2} fill={PRICES} />
    </G>
  ));

/** A printed invoice with a red PDF label. */
export const PdfPaper = () => (
  <View style={{ width: 300, height: 232 }}>
    <Svg width={300} height={232} viewBox="0 0 300 232">
      <Path d="M112 12H222A5 5 0 0 1 227 17V232H107V17A5 5 0 0 1 112 12Z" fill="#B9CCD5" />
      <Path d="M94 26H178L212 60V232H89V31A5 5 0 0 1 94 26Z" fill={color.white} />
      <Path d="M178 26L212 60H183A5 5 0 0 1 178 55Z" fill={color.line} />
      <Rect x={104} y={44} width={56} height={9} rx={3} fill={color.ink} />
      <Rect x={104} y={59} width={36} height={5} rx={2.5} fill={WORDS} />
      <Rect x={104} y={80} width={94} height={12} rx={2} fill={color.air} />
      <Lines x={104} right={198} y={103} step={15} widths={[43, 56, 36, 51, 39, 47]} h={4} price={17} />
      <Rect x={152} y={200} width={46} height={15} rx={3} fill={color.yellow} />
      <Rect x={160} y={205} width={30} height={5} rx={2.5} fill={color.ink} />
      <Path d="M66 176H89V189Z" fill="#7F1D0E" />
      <Path d="M72 124H156A6 6 0 0 1 162 130V170A6 6 0 0 1 156 176H66V130A6 6 0 0 1 72 124Z" fill="#C22F18" />
    </Svg>
    <Text aria-hidden allowFontScaling={false} style={styles.pdf}>PDF</Text>
  </View>
);

/** A phone held over a paper invoice. */
export const PhonePaper = () => (
  <Svg width={300} height={232} viewBox="0 0 300 232">
    <Path d="M57 56H172A5 5 0 0 1 177 61V232H52V61A5 5 0 0 1 57 56Z" fill={color.white} />
    <Rect x={66} y={73} width={52} height={8} rx={3} fill={color.ink} />
    <Rect x={66} y={87} width={34} height={5} rx={2.5} fill={WORDS} />
    <Rect x={66} y={105} width={97} height={11} rx={2} fill={color.air} />
    <Lines x={66} right={163} y={126} step={14} widths={[45, 58, 37, 52, 41, 48]} h={4} price={17} />
    <Path d="M137 40A24 24 0 0 1 140 28V232H131V62Z" fill={color.ink} opacity={0.1} />
    <Rect x={139} y={8} width={118} height={224} rx={19} fill={color.ink} />
    <Rect x={145} y={14} width={106} height={212} rx={14} fill="#46575F" />
    <Path d="M145 172H251V212A14 14 0 0 1 237 226H159A14 14 0 0 1 145 212Z" fill="#2B3A41" />
    <Rect x={182} y={19} width={32} height={7} rx={3.5} fill={color.ink} />
    <Path d="M162 48L236 44L240 153L158 156Z" fill={color.white} stroke="#FFD04F" strokeWidth={5} strokeLinejoin="round" />
    <G transform="rotate(-2 198 100)">
      <Rect x={170} y={59} width={30} height={6} rx={2} fill={color.ink} />
      <Rect x={170} y={74} width={58} height={8} rx={2} fill={color.air} />
      <Lines x={170} right={228} y={90} step={11} widths={[27, 35, 22, 31, 24]} h={3.5} price={10} />
    </G>
    <Circle cx={198} cy={199} r={17} fill="none" stroke={color.white} strokeWidth={3.5} />
    <Circle cx={198} cy={199} r={11.5} fill={color.white} />
  </Svg>
);

/** One page, while it is read. */
export const Page = ({ width }: { width: number }) => (
  <Svg width={width} height={width * 1.29} viewBox="0 0 124 160">
    <Rect width={124} height={160} fill={color.white} />
    <Rect x={12} y={13} width={48} height={7} rx={2} fill={color.ink} />
    <Rect x={12} y={25} width={30} height={3} rx={1.5} fill={WORDS} />
    <Rect x={86} y={13} width={26} height={3} rx={1.5} fill={WORDS} />
    <Rect x={92} y={20} width={20} height={3} rx={1.5} fill={WORDS} />
    <Rect x={12} y={38} width={100} height={8} rx={1} fill={color.air} />
    <Lines x={12} right={112} y={53} step={9} widths={[44, 58, 36, 52, 41, 62, 38, 49, 55]} h={2.6} price={14} />
    <Rect x={78} y={139} width={34} height={9} rx={1.5} fill={color.yellow} />
  </Svg>
);

const styles = StyleSheet.create({ pdf: { position: 'absolute', left: 66, top: 129, width: 96, textAlign: 'center', color: color.white, fontFamily: face(800), fontSize: 33, lineHeight: 42 } });
