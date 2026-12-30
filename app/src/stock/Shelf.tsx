import { countText, type ProductRow } from '@hana/core';
import { memo, type ReactElement, type ReactNode, useMemo } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProductPicture } from '../art/ProductPicture';
import { Icon } from '../ui/Icon';
import { Press } from '../ui/Press';
import { Shade } from '../ui/Shade';
import { color, MAX_WIDTH } from '../ui/theme';
import { Txt } from '../ui/Txt';

type Props<T> = { data: T[]; id: (item: T) => string; air: number; label: number; cell: (item: T) => ReactNode; top?: ReactElement; empty?: ReactElement };

/** Goods standing on store shelves, three or more side by side. Only the shelves on screen are drawn, so a long category stays smooth. */
export function Shelves<T>({ data, id, air, label, cell, top, empty }: Props<T>) {
  const columns = Math.max(3, Math.floor(Math.min(MAX_WIDTH, useWindowDimensions().width) / 130));
  const { bottom } = useSafeAreaInsets();
  const rows = useMemo(() => Array.from({ length: Math.ceil(data.length / columns) }, (_, i) => data.slice(i * columns, (i + 1) * columns)), [data, columns]);
  return (
    <FlatList
      data={rows}
      keyExtractor={(row) => id(row[0]!)}
      ListHeaderComponent={top}
      ListEmptyComponent={empty}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      initialNumToRender={8}
      contentContainerStyle={{ paddingBottom: bottom + 90 }}
      style={{ flex: 1, backgroundColor: color.white }}
      renderItem={({ item: row }) => (
        <View style={{ flexDirection: 'row', minHeight: air + label }}>
          <View style={[styles.air, { height: air }]}><Shade /></View>
          {row.map((item) => <View key={id(item)} style={{ flex: 1, minWidth: 0 }}>{cell(item)}</View>)}
          {Array.from({ length: columns - row.length }, (_, i) => <View key={i} style={{ flex: 1 }} />)}
        </View>
      )}
    />
  );
}

export const stockText = (stock: number | null) => (stock === null ? '재고 미확인' : stock === 0 ? '없음' : `${countText(stock)}개`);

export const PRODUCT_AIR = 92;
export const PRODUCT_LABEL = 92;

type CellProps = { product: ProductRow; onPress: (product: ProductRow) => void; /** Whether it is chosen, while several are being chosen. */ picked?: boolean };

/** Hundreds of them can be on the page. Keep `onPress` the same, and a press draws only the one that changed. */
export const ProductCell = memo(({ product: p, onPress, picked }: CellProps) => (
  <Press
    testID="goods"
    accessibilityRole={picked === undefined ? 'button' : 'checkbox'}
    aria-checked={picked}
    accessibilityLabel={[p.name, p.size, stockText(p.stock)].filter(Boolean).join(' ')}
    onPress={() => onPress(p)}
    style={{ alignItems: 'center' }}
  >
    <View style={[styles.stand, { height: PRODUCT_AIR }]}>
      <ProductPicture product={p} width={68} />
      {picked !== undefined && <View style={[styles.mark, picked && { backgroundColor: color.ink }]}>{picked && <Icon name="check" size={18} width={3} tint={color.white} />}</View>}
      {picked && <View style={styles.picked} />}
    </View>
    <View style={{ height: PRODUCT_LABEL, paddingTop: 6, paddingHorizontal: 5, alignItems: 'center' }}>
      {p.stock === null ? (
        <Txt size={18} weight={700} tint={color.muted} line={1.55} numberOfLines={1}>미확인</Txt>
      ) : (
        <Txt size={24} weight={800} tint={p.stock === 0 ? color.low : color.ink} line={1.15} numberOfLines={1} adjustsFontSizeToFit>{p.stock === 0 ? '없음' : countText(p.stock)}</Txt>
      )}
      <Txt size={16} tight={4} line={1.3} center numberOfLines={2}>
        {p.name}
        {!!p.size && <Txt size={16} tight={4} line={1.3} tint={color.muted}> {p.size}</Txt>}
      </Txt>
    </View>
  </Press>
));

const styles = StyleSheet.create({
  air: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: color.air },
  stand: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' },
  mark: { position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: color.ink, backgroundColor: color.white, alignItems: 'center', justifyContent: 'center' },
  picked: { position: 'absolute', left: 12, right: 12, bottom: 0, height: 3, backgroundColor: color.ink },
});
