import type { Picture, SupplierNote } from '@hana/core';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { ProductPicture } from '../art/ProductPicture';
import { Mark } from '../order/Pick';
import { dayText } from '../ui/date';
import { color } from '../ui/theme';
import { Txt } from '../ui/Txt';

/** The cardboard box of a company, with a few of its goods looking out. */
export const Box = ({ name, pictures, height }: { name?: string; pictures: Picture[]; height: number }) => (
  <View aria-hidden>
    <View style={styles.goods}>
      {pictures.map((p) => <View key={p.id} style={{ marginBottom: -18 }}><ProductPicture product={p} width={46} /></View>)}
    </View>
    <View style={[styles.box, { height }]}>
      <Svg width="100%" height={14} viewBox="0 0 100 14" preserveAspectRatio="none">
        <Path d="M0 0H100L95 14H5Z" fill={color.flap} />
      </Svg>
      {!!name && (
        <View style={styles.name}>
          <Txt size={name.length > 13 ? 17 : name.length > 8 ? 19 : 21} weight={800} line={1.2} tight={4} center tint={color.cartonInk} numberOfLines={2}>{name}</Txt>
        </View>
      )}
    </View>
  </View>
);

export function noteText(note: SupplierNote): string {
  if (note.kind === 'no_email') return '이메일 없음';
  if (note.kind === 'coming') return `오는 중 ${note.count}가지`;
  return note.date ? `${dayText(note.date)} 입고` : '아직 산 상품 없음';
}

export const Note = ({ note }: { note: SupplierNote }) => (note.kind === 'no_email' ? <Mark>{noteText(note)}</Mark> : <Txt size={16} weight={note.kind === 'coming' ? 700 : 500} tint={note.kind === 'coming' ? color.ink : color.muted} numberOfLines={1}>{noteText(note)}</Txt>);

const styles = StyleSheet.create({
  goods: { height: 46, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', overflow: 'hidden' },
  box: { borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: color.carton, overflow: 'hidden' },
  name: { flex: 1, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
});
