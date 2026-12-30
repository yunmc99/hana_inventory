import { Platform, Text, type TextProps, type TextStyle } from 'react-native';
import { color, face, type Weight } from './theme';

type Props = TextProps & { size?: number; weight?: Weight; tint?: string; center?: boolean; tight?: number; line?: number };

/** Korean breaks between words, not inside them. */
const KEEP = Platform.OS === 'web' ? ({ wordBreak: 'keep-all', overflowWrap: 'anywhere' } as TextStyle) : null;

/** All words in the app. `tight` is letter spacing in hundredths of the size; Korean reads best slightly tightened. */
export function Txt({ size = 17, weight = 500, tint = color.ink, center, tight = 3, line = 1.4, style, ...rest }: Props) {
  const base: TextStyle = { fontFamily: face(weight), fontSize: size, lineHeight: Math.round(size * line), letterSpacing: (-tight / 100) * size, color: tint, ...(center && { textAlign: 'center' }) };
  return <Text maxFontSizeMultiplier={1.3} lineBreakStrategyIOS="hangul-word" {...rest} style={[base, KEEP, style]} />;
}

export const Title = (props: Props) => <Txt accessibilityRole="header" weight={800} line={1.25} {...props} />;
