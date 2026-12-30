import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from '../ui/Press';
import { MenuButton } from '../ui/Screen';
import { Shade } from '../ui/Shade';
import { color } from '../ui/theme';
import { Title } from '../ui/Txt';

type Props = { title: string; back: { label: string; go: () => void }; action?: ReactNode; picture: ReactNode; children?: ReactNode; height?: number };

/** The product stands on a shelf at the top of its own page. */
export function Top({ title, back, action, picture, children, height = 178 }: Props) {
  const { top } = useSafeAreaInsets();
  const size = title.length > 24 ? 20 : title.length > 12 ? 24 : 30;
  return (
    <View style={[styles.top, { minHeight: height + top, paddingTop: top + 8 }]}>
      <Shade height={20 + top} />
      <View style={styles.bar}>
        <IconButton icon="back" label={back.label} onPress={back.go} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {action}
          <MenuButton />
        </View>
      </View>
      <View style={styles.words}>
        <Title size={size} numberOfLines={4}>{title}</Title>
        {children}
      </View>
      <View style={styles.picture}>{picture}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { backgroundColor: color.air, overflow: 'hidden' },
  bar: { flexDirection: 'row', justifyContent: 'space-between', paddingLeft: 4, paddingRight: 8 },
  words: { marginTop: 4, marginLeft: 20, marginRight: 148, paddingBottom: 14 },
  picture: { position: 'absolute', right: 36, bottom: 0 },
});
