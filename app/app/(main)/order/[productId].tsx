import { type CartData, type Choice, countText, type DashboardData, MAX_COUNT, type OrderUnit, parseCount, type ProductDetail, qtyText, rankOffers } from '@hana/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useCart, useDashboard, useProduct } from '../../../src/api/hooks';
import { useOnline } from '../../../src/api/session';
import { ProductArt } from '../../../src/art/ProductArt';
import { ProductPicture } from '../../../src/art/ProductPicture';
import { PhoneSheet } from '../../../src/order/PhoneSheet';
import { Radio } from '../../../src/order/Pick';
import { Stepper } from '../../../src/order/Stepper';
import { usePick, usePicks } from '../../../src/order/usePick';
import { about, costOf, lastText, leftText, pieceText } from '../../../src/order/words';
import { Top } from '../../../src/product/Top';
import { AboveKeys } from '../../../src/ui/AboveKeys';
import { goBack } from '../../../src/ui/back';
import { Icon } from '../../../src/ui/Icon';
import { Loaded } from '../../../src/ui/Loaded';
import { Pill, Press, TextButton } from '../../../src/ui/Press';
import { Footer, Header, OfflineBand, Problem } from '../../../src/ui/Screen';
import { color, face } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Title, Txt } from '../../../src/ui/Txt';

/** Where the person came from decides where the pick leads: back to the product, or on to the list. */
type From = 'home' | 'list' | 'product';
const HOME = { home: '/', list: '/order', product: '/stock' } as const;

const SHOWN = 6;

/** The boxes that would come. */
const Boxes = ({ product, qty, unit }: { product: ProductDetail; qty: number; unit: OrderUnit }) => (
  <View aria-hidden style={styles.boxes}>
    {Array.from({ length: Math.min(qty, SHOWN) }, (_, i) => (unit === 'box' ? <ProductArt key={i} art="box" width={48} /> : <ProductPicture key={i} product={product} width={44} />))}
    {qty > SHOWN && <Txt weight={700} style={{ alignSelf: 'center', marginLeft: 6 }}>외 {qtyText(qty - SHOWN, unit)}</Txt>}
  </View>
);

type Props = { product: ProductDetail; board: DashboardData; cart: CartData; from: From; back: () => void };

function PickPage({ product: p, board, cart, from, back }: Props) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const pick = usePick();
  const picks = usePicks();
  const offers = rankOffers(p.items);
  const now: Choice | undefined = picks[p.id] ?? cart.suppliers.flatMap((s) => s.lines).find((l) => l.productId === p.id) ?? board.low.find((l) => l.id === p.id)?.pick ?? undefined;
  const coming = board.coming.flatMap((o) => o.lines.filter((l) => l.productId === p.id).map((l) => `${o.supplier} ${qtyText(l.left, l.unit)}`));

  const [itemId, setItemId] = useState(now?.supplierItemId);
  const offer = offers.find((o) => o.item.id === itemId) ?? offers[0];
  const [text, setText] = useState(String(now?.qty || 1));
  const [unit, setUnit] = useState<OrderUnit>(now?.unit ?? 'box');
  const [problem, setProblem] = useState<string | null>(null);
  const [phoning, setPhoning] = useState(false);
  const qty = parseCount(text) ?? 0;
  const setQty = (n: number) => (setText(String(n)), setProblem(null));

  const perBox = offer?.item.perBox ?? p.perBox;
  const pieces = unit === 'box' && perBox && qty ? `${countText(qty * perBox)}개` : null;
  const cost = offer && costOf(offer.item, p, unit);
  const sum = [pieces, qty && cost ? about(cost * qty) : null].filter(Boolean).join(', ');

  function store(next: Choice, words: string) {
    pick(p.id, next);
    const before = now ? { supplierItemId: now.supplierItemId, qty: now.qty, unit: now.unit } : { ...next, qty: 0 };
    toast.show(words, () => pick(p.id, before));
    if (from === 'home') router.replace('/order');
    else back();
  }
  const good = () => {
    if (qty >= 1 && qty <= MAX_COUNT) return true;
    setProblem('수량을 1 이상 숫자로 넣어 주세요.');
    return false;
  };
  return (
    <AboveKeys>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1 }}>
        <Top title={p.name} back={{ label: '뒤로', go: back }} picture={<ProductPicture product={p} width={88} />} height={158}>
          <Txt tint={p.stock === 0 ? color.low : color.soft}>{[p.size, leftText(p.stock)].filter(Boolean).join(', ')}</Txt>
          {coming.length > 0 && <Txt weight={700}>{coming.join(', ')} 오는 중</Txt>}
        </Top>
        <OfflineBand />
        {offer ? (
          <>
            <View style={styles.head}>
              <Title size={22}>{offers.length > 1 ? '어디서 살까요?' : '파는 곳이 한 곳이에요'}</Title>
              <Txt tint={color.muted}>개당</Txt>
            </View>
            <View role="radiogroup" aria-label="거래처">
              {offers.map((o) => (
                <Radio key={o.item.id} name={o.item.supplier} mark={o.best ? '제일 쌈' : undefined} note={lastText(o.item)} price={pieceText(o.item)} on={o === offer} onPress={() => setItemId(o.item.id)} />
              ))}
            </View>
          </>
        ) : (
          <View style={{ paddingTop: 22, paddingHorizontal: 20 }}>
            <Title size={22}>파는 곳을 아직 몰라요</Title>
            <Txt size={18} tint={color.soft} line={1.55}>전화로 시켰으면 적어 둘 수 있어요. 그러면 다음부터 그 회사가 여기에 나와요.</Txt>
          </View>
        )}
        <Boxes product={p} qty={qty} unit={unit} />
        <View style={{ alignItems: 'center', paddingBottom: 14 }}>
          <Stepper name="" qty={qty} unit={unit} min={1} stored={false} onChange={setQty}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 10 }}>
              <TextInput
                accessibilityLabel="수량"
                value={text}
                onChangeText={(next) => (setText(next), setProblem(null))}
                inputMode="numeric"
                selectTextOnFocus
                maxLength={6}
                maxFontSizeMultiplier={1.1}
                style={styles.input}
              />
              <Press accessibilityLabel={unit === 'box' ? '박스, 낱개로 바꾸기' : '낱개, 박스로 바꾸기'} onPress={() => setUnit(unit === 'box' ? 'each' : 'box')} style={styles.unit}>
                <Txt size={19} weight={700}>{unit === 'box' ? '박스' : '낱개'}</Txt>
                <Icon name="down" size={20} width={2.4} />
              </Press>
            </View>
          </Stepper>
          <Txt size={18} tint={color.soft} style={{ marginTop: 8, minHeight: 27 }}>{sum}</Txt>
          <Problem>{problem}</Problem>
          {offer && <TextButton onPress={() => good() && setPhoning(true)}>전화로 시켰어요</TextButton>}
        </View>
      </ScrollView>
      <Footer>
        {offer ? (
          <>
            {!!now?.qty && <Pill tone="light" disabled={!online} style={{ width: 124 }} onPress={() => store({ supplierItemId: now.supplierItemId, qty: 0, unit: now.unit }, `${p.name} 안 시킴`)}>안 시키기</Pill>}
            <Pill
              disabled={!online}
              style={{ flex: 1 }}
              onPress={() => good() && store({ supplierItemId: offer.item.id, qty, unit }, `${p.name} ${offer.item.supplier} ${qtyText(qty, unit)}${from === 'product' ? ' 담음' : ''}`)}
            >
              이대로 정하기
            </Pill>
          </>
        ) : (
          <Pill disabled={!online} style={{ flex: 1 }} onPress={() => good() && setPhoning(true)}>전화로 시켰어요</Pill>
        )}
      </Footer>
      {phoning && (
        <PhoneSheet
          product={p}
          supplierId={offer?.item.supplierId}
          qty={qty}
          unit={unit}
          onClose={() => setPhoning(false)}
          onDone={(supplier) => {
            setPhoning(false);
            toast.show(`${supplier}, 오는 중에 넣음`);
            router.dismissTo({ pathname: '/', params: { tab: 'coming' } });
          }}
        />
      )}
    </AboveKeys>
  );
}

export default function PickOffer() {
  const router = useRouter();
  const { productId, from: came } = useLocalSearchParams<{ productId: string; from?: string }>();
  const from: From = came === 'home' || came === 'product' ? came : 'list';
  const back = () => goBack(router, HOME[from]);
  const product = useProduct(productId);
  const board = useDashboard();
  const cart = useCart();
  const ready = product.data && board.data && cart.data;
  return (
    <>
      {!ready && <Header title="발주" back={{ label: '뒤로', go: back }} />}
      <Loaded query={product}>
        {(p) => <Loaded query={board}>{(b) => <Loaded query={cart}>{(c) => <PickPage key={p.id} product={p} board={b} cart={c} from={from} back={back} />}</Loaded>}</Loaded>}
      </Loaded>
    </>
  );
}

const styles = StyleSheet.create({
  head: { paddingTop: 20, paddingHorizontal: 20, paddingBottom: 8, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  boxes: { minHeight: 64, marginTop: 22, marginBottom: 16, marginHorizontal: 20, borderBottomWidth: 6, borderBottomColor: color.air, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2 },
  input: { width: 92, height: 56, padding: 0, borderBottomWidth: 3, borderBottomColor: color.ink, color: color.ink, textAlign: 'center', fontFamily: face(700), fontSize: 38, letterSpacing: -1.4 },
  unit: { minHeight: 56, paddingLeft: 10, flexDirection: 'row', alignItems: 'center', gap: 2 },
});
