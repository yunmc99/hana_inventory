import { StyleSheet, View } from 'react-native';
import { Press } from '../ui/Press';
import { color } from '../ui/theme';
import { Txt } from '../ui/Txt';

/** One company to choose, with whatever there is to say about it. */
export const Radio = ({ name, on, onPress, mark, note, price }: { name: string; on: boolean; onPress: () => void; mark?: string; note?: string; /** For one piece. */ price?: string }) => (
  <Press accessibilityRole="radio" accessibilityLabel={[name, mark, price && `개당 ${price}`, note].filter(Boolean).join(', ')} aria-checked={on} onPress={onPress} style={[styles.line, on && { backgroundColor: color.air }]}>
    <View style={[styles.dot, on && styles.on]} />
    <View style={{ flex: 1, minWidth: 0 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 }}>
        <Txt size={19} weight={700} line={1.35}>{name}</Txt>
        {!!mark && <Mark>{mark}</Mark>}
      </View>
      {!!note && <Txt size={16} line={1.35} tint={color.soft}>{note}</Txt>}
    </View>
    {!!price && <Txt size={/^\$/.test(price) ? 25 : 17} weight={/^\$/.test(price) ? 700 : 600} style={{ flexShrink: 0 }}>{price}</Txt>}
  </Press>
);

export const Mark = ({ children }: { children: string }) => (
  <View style={styles.mark}><Txt size={16} weight={700} line={1.3} numberOfLines={1}>{children}</Txt></View>
);

const styles = StyleSheet.create({
  line: { minHeight: 66, paddingVertical: 6, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: color.white },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#7E9097', backgroundColor: color.white },
  on: { borderWidth: 7, borderColor: color.ink },
  mark: { paddingVertical: 2, paddingHorizontal: 9, borderRadius: 12, backgroundColor: color.yellow },
});
