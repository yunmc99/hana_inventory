import type { ProductRow } from '@hana/core';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useProduct, useSaveStock } from '../api/hooks';
import { useOnline } from '../api/session';
import { ProductPicture } from '../art/ProductPicture';
import { wasBought } from '../product/history';
import { CountBox } from '../ui/CountBox';
import { dayText } from '../ui/date';
import { Pill } from '../ui/Press';
import { OfflineBand } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';
import { stockText } from './Shelf';
import { useCount } from './useCount';

/** Fixes the count of one product without leaving the shelf. */
export function CountSheet({ product: row, onClose }: { product: ProductRow; onClose: () => void }) {
  const router = useRouter();
  const online = useOnline();
  const { data } = useProduct(row.id);
  const product = data ?? row;
  const count = useCount(product.stock);
  const save = useSaveStock(onClose);
  const facts: [string, string][] = [
    ['저장된 개수', stockText(product.stock)],
    ['지난번 산 곳', data ? (data.history.find(wasBought)?.supplier ?? '기록 없음') : ''],
    ['마지막으로 센 날', data ? (data.countedAt ? dayText(data.countedAt) : '아직 안 셈') : ''],
  ];
  return (
    <Sheet label="개수 고치기" onClose={onClose} pad={false}>
      <View style={styles.top}>
        <Title size={product.name.length > 14 ? 22 : 27} weight={700} numberOfLines={2}>{product.name}</Title>
        <Txt line={1.6}>{product.size}</Txt>
        <View style={{ position: 'absolute', right: 22, bottom: 0 }}><ProductPicture product={product} width={90} /></View>
      </View>
      <OfflineBand />
      <View style={{ paddingTop: 18, paddingHorizontal: 20, paddingBottom: 22 }}>
        <CountBox count={count} perBox={product.perBox} />
        <View style={{ marginTop: 18, marginBottom: 20, marginHorizontal: 4 }}>
          {facts.map(([what, value]) => (
            <View key={what} style={styles.fact}>
              <Txt tint={color.muted}>{what}</Txt>
              <Txt weight={600} numberOfLines={1} style={{ flexShrink: 1 }}>{value}</Txt>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pill tone="light" height={60} style={{ width: 112 }} onPress={() => (onClose(), router.push(`/product/${product.id}`))}>자세히</Pill>
          <Pill height={60} style={{ flex: 1 }} busy={save.isPending} disabled={!online || !count.change} onPress={() => save.mutate({ product, change: count.change! })}>개수 저장</Pill>
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  top: { minHeight: 124, paddingTop: 22, paddingLeft: 24, paddingRight: 122, paddingBottom: 12, backgroundColor: color.air, overflow: 'hidden' },
  fact: { minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
});
