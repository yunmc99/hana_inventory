import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon } from './Icon';
import { Press } from './Press';
import { color } from './theme';
import { Txt } from './Txt';

/** A line that opens something: what it is on the left, how it stands on the right. */
export const GoLine = ({ name, value, label, picture, onPress }: { name: string; value?: string; label?: string; picture?: ReactNode; onPress: () => void }) => (
  <Press accessibilityLabel={label ?? [name, value].filter(Boolean).join(', ')} onPress={onPress} style={[styles.line, !!picture && { paddingLeft: 16 }]}>
    {picture && <View style={{ width: 46, alignItems: 'center' }}>{picture}</View>}
    <Txt size={19} weight={700} style={{ flexGrow: 1, flexShrink: 1 }}>{name}</Txt>
    {!!value && <Txt tint={color.soft} numberOfLines={1} style={{ flexShrink: 1 }}>{value}</Txt>}
    <Icon name="next" size={24} tint={color.muted} />
  </Press>
);

const styles = StyleSheet.create({
  line: { minHeight: 60, paddingVertical: 6, paddingLeft: 20, paddingRight: 12, borderTopWidth: 1, borderTopColor: color.line, backgroundColor: color.white, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
