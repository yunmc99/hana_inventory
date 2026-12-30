import { countText, type ProductRow, ro } from '@hana/core';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useAct, useCategories } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { ProductPicture } from '../art/ProductPicture';
import { placeText } from '../category/placeText';
import { homeOf, shelfOf, type Way } from '../product/open';
import { Pill } from '../ui/Press';
import { OfflineBand } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { color } from '../ui/theme';
import { useToast } from '../ui/Toast';
import { Title, Txt } from '../ui/Txt';

type Props = { product: ProductRow; way: Extract<Way, { into: string }>; onClose: () => void };

/** Goods that were to be added here stand on another shelf already. */
export function Known({ product: p, way, onClose }: Props) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const categories = useCategories().data;
  const now = placeText(categories, p);
  const to = { categoryId: way.into, sub: way.sub };
  const move = useAct(() => api.write('POST', '/api/products/move', { ids: [p.id], ...to }), {
    done: () => {
      toast.show(`${p.name} 옮김`, () => router.push(homeOf(way)), '하나 더');
      router.dismissTo(shelfOf(way));
    },
  });
  return (
    <Sheet label="이미 있는 상품이에요" onClose={onClose}>
      <Title size={25}>이미 있는 상품이에요</Title>
      <View style={styles.band}>
        <View style={{ flex: 1, paddingVertical: 16 }}>
          <Txt size={20} weight={700}>{p.name}</Txt>
          <Txt tint={color.soft}>{[p.size, p.stock === null ? '재고 미확인' : `남은 개수 ${countText(p.stock)}개`].filter(Boolean).join(', ')}</Txt>
          <Txt weight={700} style={{ marginTop: 2 }}>{now ? `지금 ${now}에 있어요` : '아직 카테고리가 없어요'}</Txt>
        </View>
        <ProductPicture product={p} width={72} />
      </View>
      <View style={{ gap: 10 }}>
        <View style={{ marginHorizontal: -20 }}><OfflineBand /></View>
        <Pill height={62} busy={move.isPending} disabled={!online} onPress={() => move.mutate(undefined)}>{`${ro(placeText(categories, to))} 옮기기`}</Pill>
        <Pill tone="light" height={62} onPress={onClose}>그대로 두기</Pill>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  band: { marginTop: 16, marginBottom: 18, marginHorizontal: -20, paddingHorizontal: 20, overflow: 'hidden', backgroundColor: color.air, flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
});
