import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, type PressableProps, type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import { Icon, type IconName } from './Icon';
import { color, type Weight } from './theme';
import { Txt } from './Txt';

/** Anything that can be pressed. It dims while held, so a slow answer never looks like a missed press. */
export const Press = ({ style, ...rest }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }) => (
  <Pressable accessibilityRole="button" {...rest} style={({ pressed }) => [style, pressed && { opacity: 0.6 }]} />
);

type PillProps = { children: string; onPress: () => void; label?: string; tone?: keyof typeof TONES; icon?: IconName; disabled?: boolean; busy?: boolean; height?: number; size?: number; style?: StyleProp<ViewStyle> };

const TONES = { dark: [color.ink, color.white], light: [color.air, color.ink], white: [color.white, color.ink], warn: [color.warnGround, color.warn], carton: [color.cartonInk, color.white], yellow: [color.yellow, color.ink] } as const;

export function Pill({ children, onPress, label, tone = 'dark', icon, disabled, busy, height = 58, size = 19, style }: PillProps) {
  const [back, ink] = TONES[tone];
  const off = disabled || busy;
  return (
    <Press accessibilityLabel={label ?? children} accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={onPress} style={[styles.pill, { height, borderRadius: height / 2, backgroundColor: off ? color.off : back }, style]}>
      {busy ? <ActivityIndicator color={color.white} /> : (
        <>
          {icon && <Icon name={icon} size={24} tint={off ? color.white : ink} />}
          <Txt size={size} weight={700} tint={off ? color.white : ink} numberOfLines={1}>{children}</Txt>
        </>
      )}
    </Press>
  );
}

export const IconButton = ({ icon, label, onPress, size = 28, tint, style }: { icon: IconName; label: string; onPress: () => void; size?: number; tint?: string; style?: StyleProp<ViewStyle> }) => (
  <Press accessibilityLabel={label} onPress={onPress} style={[styles.icon, style]}>
    <Icon name={icon} size={size} tint={tint} />
  </Press>
);

export const TextButton = ({ children, label, onPress, tint, size = 17, weight = 600, underline = true, disabled, style }: { children: ReactNode; label?: string; onPress: () => void; tint?: string; size?: number; weight?: Weight; underline?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle> }) => (
  <Press accessibilityLabel={label} disabled={disabled} onPress={onPress} style={[styles.text, style]}>
    <Txt size={size} weight={weight} tint={disabled ? color.off : tint} style={underline && { textDecorationLine: 'underline' }}>{children}</Txt>
  </Press>
);

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14 },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  text: { minHeight: 48, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
});
