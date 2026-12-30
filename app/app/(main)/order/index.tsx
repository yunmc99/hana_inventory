import { type CartStart, countText, type LowRow } from '@hana/core';
import { useRouter } from 'expo-router';
import { FlatList, StyleSheet, View } from 'react-native';
import { useAct, useCart, useDashboard } from '../../../src/api/hooks';
import { api, useOnline } from '../../../src/api/session';
import { ProductPicture } from '../../../src/art/ProductPicture';
import { movedText } from '../../../src/order/notes';
import { Mark } from '../../../src/order/Pick';
import { Stepper } from '../../../src/order/Stepper';
import { Unsent } from '../../../src/order/Unsent';
import { draft, usePick, usePicks } from '../../../src/order/usePick';
import { about, costOf, leftText, offerOf, pieceText } from '../../../src/order/words';
import { goBack } from '../../../src/ui/back';
import { Icon } from '../../../src/ui/Icon';
import { Empty, Loaded } from '../../../src/ui/Loaded';
import { Pill, Press } from '../../../src/ui/Press';
import { Footer, Header, OfflineBand } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Txt } from '../../../src/ui/Txt';

function Row({ product: p }: { product: LowRow }) {
  const router = useRouter();
  const pick = usePick();
  const chosen = p.pick;
  const offer = offerOf(p, chosen?.supplierItemId);
  const price = offer && (offer.item.last ? `${offer.item.last.eachPrice === null ? '' : '개당 '}${pieceText(offer.item)}` : '가격 모름');
  const from = offer ? `${offer.item.supplier} ${price}` : '파는 곳 모름';
  const best = !!offer?.best && !!chosen?.qty;
  return (
    <View testID="low" style={{ marginBottom: 8, backgroundColor: color.white }}>
      <Press
        accessibilityLabel={[p.name, from, best && '제일 쌈', leftText(p.stock), '회사와 수량 고르기'].filter(Boolean).join(', ')}
        onPress={() => router.push({ pathname: '/order/[productId]', params: { productId: p.id, from: 'list' } })}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.top}>
        <View aria-hidden style={styles.words}>
          <View style={{ width: 50, alignItems: 'center', opacity: chosen?.qty ? 1 : 0.35 }}><ProductPicture product={p} width={46} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt size={19} weight={700} tight={4} line={1.3} numberOfLines={4}>{p.name}</Txt>
            <Txt size={16} tint={p.stock === 0 ? color.low : color.muted}>{leftText(p.stock)}</Txt>
          </View>
        </View>
        {chosen && <Stepper name={p.name} qty={chosen.qty} unit={chosen.unit} none="안 시킴" onChange={(qty) => pick(p.id, { ...chosen, qty })} />}
      </View>
      <View aria-hidden style={styles.from}>
        <View style={styles.offer}>
          <Txt weight={700} numberOfLines={1}>{offer?.item.supplier ?? '파는 곳을 아직 몰라요'}</Txt>
          {offer && <Txt>{price}</Txt>}
          {best && <Mark>제일 쌈</Mark>}
        </View>
        <Icon name="next" size={24} width={2.4} />
      </View>
    </View>
  );
}

export default function LowList() {
  const router = useRouter();
  const online = useOnline();
  const board = useDashboard();
  const cart = useCart();
  const picks = usePicks();
  const toast = useToast();
  const low = (board.data?.low ?? []).map((p) => ({ ...p, pick: picks[p.id] ?? p.pick }));
  const here = new Set(low.map((p) => p.id));
  /** Picked on the page of a product that is not running low. */
  const extra = (cart.data?.suppliers ?? []).flatMap((s) => s.lines.filter((l) => !here.has(l.productId)).map((l) => ({ ...l, supplierId: s.supplierId })));

  const chosen = low.flatMap((p) => {
    const offer = p.pick?.qty ? offerOf(p, p.pick.supplierItemId) : undefined;
    return offer ? [{ supplierId: offer.item.supplierId, sum: (costOf(offer.item, p, p.pick!.unit) ?? 0) * p.pick!.qty }] : [];
  });
  const all = [...chosen, ...extra.map((l) => ({ supplierId: l.supplierId, sum: (l.cost ?? 0) * l.qty }))];
  const sum = all.reduce((n, x) => n + x.sum, 0);
  const companies = new Set(all.map((x) => x.supplierId)).size;

  const start = useAct(async () => {
    await draft.settled();
    return api.write<CartStart>('POST', '/api/cart/start');
  }, {
    done: ({ moved }) => {
      if (moved.length) toast.show(movedText(moved));
      router.push('/order/cart');
    },
  });
  return (
    <>
      <Header title={board.data ? `부족한 상품 ${countText(low.length)}` : '부족한 상품'} size={29} back={{ label: '뒤로', go: () => goBack(router, '/') }} />
      <OfflineBand />
      <Unsent />
      <View style={{ flex: 1, backgroundColor: color.air }}>
        <Loaded query={board}>
          {() => (
            <FlatList
              data={low}
              keyExtractor={(p) => p.id}
              renderItem={({ item }) => <Row product={item} />}
              initialNumToRender={8}
              ListEmptyComponent={<Empty title="부족한 상품이 없어요." />}
              ListFooterComponent={extra.length ? <Txt size={18} center style={{ paddingVertical: 14, paddingHorizontal: 24 }}>{`따로 담은 ${extra.length}가지도 발주서에 들어가요.`}</Txt> : undefined}
            />
          )}
        </Loaded>
      </View>
      <Footer>
        <Txt weight={600} style={{ flex: 1, alignSelf: 'center', paddingLeft: 4 }}>{companies ? `회사 ${companies}곳${sum ? `, ${about(sum)}` : ''}` : '고른 상품이 없어요'}</Txt>
        <Pill busy={start.isPending} disabled={!online || !companies} onPress={() => start.mutate(undefined)} style={{ paddingHorizontal: 26 }}>발주서 만들기</Pill>
      </Footer>
    </>
  );
}

const styles = StyleSheet.create({
  top: { paddingTop: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, pointerEvents: 'box-none' },
  words: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, pointerEvents: 'none' },
  from: { minHeight: 46, paddingLeft: 74, paddingRight: 12, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 8, pointerEvents: 'none' },
  offer: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2 },
});
