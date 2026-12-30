import type { Art } from '@hana/core';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { ProductPicture } from '../art/ProductPicture';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';

type Props = { name: string; note?: string; goods: { id: string; art: Art; photoId: string | null }[]; children: ReactNode };

/** The cardboard box of one company, with its goods waiting on the plank above. */
export const Carton = ({ name, note, goods, children }: Props) => (
  <View testID="company" style={{ marginHorizontal: 16, marginBottom: 24 }}>
    {goods.length > 0 && (
      <View style={styles.plank}>
        <View style={styles.wood} />
        {goods.slice(0, 6).map((p) => <View key={p.id} style={{ marginBottom: -13 }}><ProductPicture product={p} width={72} /></View>)}
      </View>
    )}
    <View style={[styles.box, !goods.length && { borderTopLeftRadius: 12, borderTopRightRadius: 12 }]}>
      <Svg width="100%" height={24} viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden>
        <Path d="M0 0H100L95 24H5Z" fill={color.flap} />
      </Svg>
      <View style={{ paddingTop: 12, paddingHorizontal: 16, paddingBottom: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
          <Title size={25} tint={color.cartonInk} style={{ flexShrink: 1 }}>{name}</Title>
          {!!note && <Txt weight={600} tint={color.cartonInk} style={{ flexShrink: 0 }}>{note}</Txt>}
        </View>
        {children}
      </View>
    </View>
  </View>
);

const styles = StyleSheet.create({
  plank: { height: 84, marginHorizontal: 14, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'flex-end', gap: 4, overflow: 'hidden' },
  wood: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 16, backgroundColor: color.plank },
  box: { borderTopLeftRadius: 3, borderTopRightRadius: 3, borderBottomLeftRadius: 12, borderBottomRightRadius: 12, overflow: 'hidden', backgroundColor: color.carton },
});
