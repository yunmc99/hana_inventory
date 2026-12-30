import { type ComingOrder, LOW, type LowRow, qtyText } from '@hana/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDashboard } from '../../src/api/hooks';
import { ProductPicture } from '../../src/art/ProductPicture';
import { Carton } from '../../src/order/Carton';
import { ReceiveSheet } from '../../src/order/ReceiveSheet';
import { Unsent } from '../../src/order/Unsent';
import { stockText } from '../../src/stock/Shelf';
import { Empty, Loaded } from '../../src/ui/Loaded';
import { Pill, Press } from '../../src/ui/Press';
import { Footer, MenuButton, OfflineBand } from '../../src/ui/Screen';
import { Shade } from '../../src/ui/Shade';
import { color } from '../../src/ui/theme';
import { Txt } from '../../src/ui/Txt';

const SPOTS = Array.from({ length: LOW }, (_, i) => i);

/** A shelf with room for five. The empty places show what is missing. */
function LowShelf({ product: p }: { product: LowRow }) {
  const router = useRouter();
  const open = () => router.push(`/product/${p.id}`);
  return (
    <View testID="low">
      <Press accessibilityLabel={`${p.name} ${stockText(p.stock)}`} onPress={open} style={styles.shelf}>
        <Shade />
        {SPOTS.map((i) => <View key={i} style={{ opacity: i < (p.stock ?? 0) ? 1 : 0.24 }}><ProductPicture product={p} width={60} /></View>)}
      </Press>
      <View style={styles.label}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt size={19} weight={700} line={1.3} numberOfLines={2}>
            {p.name} <Txt size={19} line={1.3} tint={p.stock === 0 ? color.low : color.muted}>{stockText(p.stock)}</Txt>
          </Txt>
          {p.lastOut && <Txt size={16} line={1.3} tint={color.soft}>지난번에 품절</Txt>}
        </View>
        <Pill label={`${p.name} 발주`} height={44} size={17} onPress={() => router.push({ pathname: '/order/[productId]', params: { productId: p.id, from: 'home' } })} style={{ paddingHorizontal: 20 }}>발주</Pill>
      </View>
    </View>
  );
}

const agoText = (days: number) => (days === 0 ? '오늘' : days === 1 ? '어제' : `${days}일 전`);

const Coming = ({ order, onReceive }: { order: ComingOrder; onReceive: () => void }) => (
  <Carton name={order.supplier} note={`${agoText(order.days)} 발주`} goods={order.lines.map((l) => ({ ...l, id: l.productId }))}>
    <View style={{ paddingTop: 10, paddingBottom: 16, gap: 4 }}>
      {order.lines.map((l) => (
        <View key={l.lineId} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <Txt size={18} line={1.5} tint={color.cartonInk} style={{ flexShrink: 1 }}>{[l.name, l.size].filter(Boolean).join(' ')}</Txt>
          <Txt size={18} weight={700} line={1.5} tint={color.cartonInk} style={{ flexShrink: 0 }}>{qtyText(l.left, l.unit)}</Txt>
        </View>
      ))}
    </View>
    <Pill label={`${order.supplier} 받음`} tone="carton" height={54} onPress={onReceive}>받음</Pill>
  </Carton>
);

function Tab({ name, count, on, onPress }: { name: string; count: number | undefined; on: boolean; onPress: () => void }) {
  return (
    <Press accessibilityRole="tab" accessibilityLabel={count === undefined ? name : `${name} ${count}`} aria-selected={on} onPress={onPress} style={{ minHeight: 48, justifyContent: 'center' }}>
      <Txt size={30} weight={800} line={1.2} tint={on ? color.ink : '#566C76'} numberOfLines={1}>{name}{count !== undefined && ` ${count}`}</Txt>
    </Press>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const { top } = useSafeAreaInsets();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const coming = tab === 'coming';
  const board = useDashboard();
  const [receiving, setReceiving] = useState<string | null>(null);
  const arriving = board.data?.coming.find((o) => o.orderId === receiving);
  const low = board.data?.low.length;
  return (
    <View style={{ flex: 1, backgroundColor: color.air }}>
      <View role="banner" style={[styles.top, { paddingTop: top + 12 }]}>
        <View role="tablist" style={{ flex: 1, flexDirection: 'row', gap: 18 }}>
          <Tab name="부족" count={low} on={!coming} onPress={() => router.setParams({ tab: 'low' })} />
          <Tab name="오는 중" count={board.data?.coming.reduce((n, o) => n + o.lines.length, 0)} on={coming} onPress={() => router.setParams({ tab: 'coming' })} />
        </View>
        <MenuButton />
      </View>
      <OfflineBand />
      <Unsent />
      <View style={{ flex: 1 }}>
        <Loaded query={board}>
          {(data) =>
            coming ? (
              <ScrollView contentContainerStyle={{ paddingTop: 4, paddingBottom: 24 }}>
                {data.coming.map((o) => <Coming key={o.orderId} order={o} onReceive={() => setReceiving(o.orderId)} />)}
                {!data.coming.length && <Empty title="기다리는 물건이 없어요." />}
              </ScrollView>
            ) : (
              <FlatList
                data={data.low}
                keyExtractor={(p) => p.id}
                renderItem={({ item }) => <LowShelf product={item} />}
                initialNumToRender={6}
                ListEmptyComponent={<Empty title="부족한 상품이 없어요.">{`${LOW}개 이하로 줄면 여기에 떠요.`}</Empty>}
                contentContainerStyle={{ paddingBottom: 24 }}
              />
            )
          }
        </Loaded>
      </View>
      <Footer>
        <Pill tone="light" icon="scan" height={54} size={18} style={{ flex: 1 }} onPress={() => router.navigate('/scan')}>스캔</Pill>
        {!coming && !!low && <Pill height={54} size={18} style={{ flex: 1.4 }} onPress={() => router.push('/order')}>한꺼번에 발주</Pill>}
        {(coming || low === 0) && <Pill height={54} size={18} style={{ flex: 1.4 }} onPress={() => router.push('/receive')}>invoice 넣기</Pill>}
      </Footer>
      {arriving && <ReceiveSheet key={arriving.orderId} supplier={arriving.supplier} lines={arriving.lines} onClose={() => setReceiving(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', paddingBottom: 12, paddingLeft: 20, paddingRight: 8 },
  shelf: { height: 88, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', overflow: 'hidden' },
  label: { minHeight: 60, paddingVertical: 8, paddingLeft: 20, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: color.white, borderBottomWidth: 1, borderBottomColor: '#C3D6DF' },
});
