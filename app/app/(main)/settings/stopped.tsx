import type { ProductRow } from '@hana/core';
import { useRouter } from 'expo-router';
import { FlatList, StyleSheet, View } from 'react-native';
import { useAct, useProducts } from '../../../src/api/hooks';
import { api, useOnline } from '../../../src/api/session';
import { ProductPicture } from '../../../src/art/ProductPicture';
import { goBack } from '../../../src/ui/back';
import { dayText } from '../../../src/ui/date';
import { Empty, Loaded } from '../../../src/ui/Loaded';
import { Pill, Press } from '../../../src/ui/Press';
import { Header, OfflineBand } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Txt } from '../../../src/ui/Txt';

/** "11월 2일에 중지", but "오늘 중지". */
const since = (day: string) => `${day}${day.endsWith('일') ? '에' : ''} 중지`;

export default function Stopped() {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const products = useProducts({ status: 'stopped' });
  const stop = useAct((p: ProductRow) => api.write('POST', `/api/products/${p.id}/stop`), { done: (_, p) => toast.show(`${p.name} 판매 중지함`) });
  const resume = useAct((p: ProductRow) => api.write('POST', `/api/products/${p.id}/resume`), { done: (_, p) => toast.show(`${p.name} 다시 팔아요`, () => stop.mutate(p)) });
  return (
    <>
      <Header title="판매 중지한 상품" back={{ label: '설정으로', go: () => goBack(router, '/settings') }} />
      <OfflineBand />
      <Loaded query={products}>
        {(rows) => (
          <FlatList
            data={rows}
            keyExtractor={(p) => p.id}
            ListEmptyComponent={<Empty title="판매 중지한 상품이 없어요." />}
            contentContainerStyle={{ paddingBottom: 90 }}
            renderItem={({ item: p }) => (
              <View style={styles.row}>
                <Press accessibilityLabel={`${p.name} 자세히`} onPress={() => router.push(`/product/${p.id}`)} style={styles.product}>
                  <View style={{ width: 48, alignItems: 'center', opacity: 0.55 }}><ProductPicture product={p} width={40} /></View>
                  <View style={{ flex: 1 }}>
                    <Txt size={19} weight={700} line={1.3} numberOfLines={2}>{p.name}</Txt>
                    <Txt size={16} tint={color.soft}>{[p.size, since(dayText(p.stoppedAt))].filter(Boolean).join(', ')}</Txt>
                  </View>
                </Press>
                <Pill tone="light" height={46} size={17} label={`${p.name} 다시 팔기`} busy={resume.isPending && resume.variables.id === p.id} disabled={!online || resume.isPending} onPress={() => resume.mutate(p)}>다시 팔기</Pill>
              </View>
            )}
          />
        )}
      </Loaded>
    </>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 76, paddingRight: 14, borderTopWidth: 1, borderTopColor: color.line, flexDirection: 'row', alignItems: 'center', gap: 10 },
  product: { flex: 1, minHeight: 76, paddingVertical: 8, paddingLeft: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
