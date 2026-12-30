import { StyleSheet } from 'react-native';
import { Press } from './Press';
import { color } from './theme';
import { Txt } from './Txt';

/** One of a few short answers beside each other. They stand in a `radiogroup`. */
export const Option = ({ children, label, on, onPress }: { children: string; label?: string; on: boolean; onPress: () => void }) => (
  <Press accessibilityRole="radio" accessibilityLabel={label ?? children} aria-checked={on} onPress={onPress} style={[styles.option, on && { backgroundColor: color.ink }]}>
    <Txt weight={700} tint={on ? color.white : color.ink}>{children}</Txt>
  </Press>
);

const styles = StyleSheet.create({ option: { minWidth: 84, height: 46, paddingHorizontal: 18, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: color.air } });
