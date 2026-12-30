import { type CartLine, type CartSupplier, formatMoney, type OrderNote, qtyText, sumUp } from '@hana/core';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useAct, useCart } from '../../../src/api/hooks';
import { api, useOnline } from '../../../src/api/session';
import { Carton } from '../../../src/order/Carton';
import { Stepper } from '../../../src/order/Stepper';
import { draft, usePick, usePicks } from '../../../src/order/usePick';
import { about } from '../../../src/order/words';
import { goBack } from '../../../src/ui/back';
import { Empty, Loaded } from '../../../src/ui/Loaded';
import { Pill } from '../../../src/ui/Press';
import { Header, OfflineBand } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Title, Txt } from '../../../src/ui/Txt';

const Said = ({ children }: { children: string }) => <View style={styles.said}><Txt weight={700} tint={color.warn}>{children}</Txt></View>;

const Row = ({ line: l, onChange }: { line: Pick<CartLine, 'name' | 'qty' | 'unit'>; onChange?: (qty: number) => void }) => (
  <View style={styles.line}>
    <Txt size={18} weight={700} line={1.3} tint={color.cartonInk} style={{ flex: 1, minWidth: 0 }}>{l.name}</Txt>
    {onChange ? <Stepper name={l.name} qty={l.qty} unit={l.unit} back={color.flap} onChange={onChange} /> : <Txt size={18} weight={700} tint={color.cartonInk} style={{ flexShrink: 0 }}>{qtyText(l.qty, l.unit)}</Txt>}
  </View>
);

/**
 * An order that did not go out, or that nobody knows about, with what it says itself. It is never sent again as it is:
 * the draft may have changed since, and only the draft is checked before it goes out.
 */
function Stuck({ order: o, later }: { order: OrderNote; /** Put into the draft after it. */ later: number }) {
  const toast = useToast();
  const online = useOnline();
  const unsure = o.state === 'unsure';
  const settle = useAct((sent: boolean) => (sent ? api.write('POST', `/api/orders/${o.orderId}/sent`) : api.write('DELETE', `/api/orders/${o.orderId}`)), {
    done: (_, sent) => toast.show(`${o.supplier} ${sent ? (unsure ? '보냄' : '발주함') : unsure ? '안 간 것으로 적음' : '발주 안 함'}`),
  });
  const off = !online || settle.isPending;
  return (
    <Carton name={o.supplier} note={`${o.lines.length}가지`} goods={o.lines.map((l) => ({ ...l, id: l.productId }))}>
      <Said>{unsure ? `${o.message} 보낸 메일함을 봐 주세요.` : `안 보냈어요. ${o.message}`}</Said>
      <View style={{ marginTop: 6 }}>{o.lines.map((l) => <Row key={l.lineId} line={l} />)}</View>
      {later > 0 && <Txt tint={color.cartonInk} line={1.45} style={{ marginTop: 8 }}>{`그 뒤에 담은 ${later}가지는 이것을 정한 다음에 보낼 수 있어요.`}</Txt>}
      <View style={styles.answers}>
        <Pill tone="white" height={54} size={18} style={{ flexGrow: 1 }} disabled={off} onPress={() => settle.mutate(false)}>{unsure ? '안 갔어요' : '발주 안 하기'}</Pill>
        <Pill tone="carton" height={54} size={18} style={{ flexGrow: 1 }} disabled={off} onPress={() => settle.mutate(true)}>{unsure ? '갔어요' : '다른 방법으로 시켰어요'}</Pill>
      </View>
    </Carton>
  );
}

function Company({ supplier: s, order }: { supplier: CartSupplier; order: OrderNote | undefined }) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const pick = usePick();
  const sending = order?.state === 'sending';
  const { total, unknownPrices, short } = sumUp(s.lines, s.minOrder);
  function change(l: CartLine, qty: number) {
    const { supplierItemId, unit } = l;
    pick(l.productId, { supplierItemId, unit, qty });
    if (!qty) toast.show(`${l.name} 뺐음`, () => pick(l.productId, { supplierItemId, unit, qty: l.qty }));
  }
  const notes = [
    short !== null && `최소 주문까지 ${formatMoney(short)} 모자라요.`,
    short !== null && s.shipFee !== null && `배송비 ${formatMoney(s.shipFee)}`,
    !!unknownPrices && total > 0 && `가격 모르는 ${unknownPrices}가지는 뺀 금액이에요.`,
  ].filter(Boolean);
  return (
    <Carton name={s.supplier} note={total ? about(total) : '가격 모름'} goods={s.lines.map((l) => ({ ...l, id: l.productId }))}>
      {order?.state === 'failed' && <Said>{`안 보냈어요. ${order.message}`}</Said>}
      <View style={{ marginTop: 6 }}>{s.lines.map((l) => <Row key={l.productId} line={l} onChange={sending ? undefined : (qty) => change(l, qty)} />)}</View>
      {notes.length > 0 && <Txt tint={color.cartonInk} line={1.45} style={{ marginTop: 8 }}>{notes.join(' ')}</Txt>}
      {sending ? (
        <Txt weight={700} tint={color.cartonInk} style={{ marginTop: 12 }}>지금 보내고 있어요.</Txt>
      ) : (
        <Pill
          tone="carton"
          height={54}
          size={18}
          disabled={!online}
          label={`${s.supplier} ${s.email ? '이메일' : '내용'} 확인하기`}
          style={{ marginTop: 14 }}
          onPress={() => void draft.settled().then(() => router.push({ pathname: '/order/mail', params: { supplier: s.supplierId } }))}
        >
          {s.email ? '이메일 확인하기' : '내용 확인하기'}
        </Pill>
      )}
    </Carton>
  );
}

const DONE = { email: '보냄', copy: '발주함', phone: '전화로 시킴' };

export default function Cart() {
  const router = useRouter();
  const cart = useCart();
  const picks = usePicks();
  return (
    <>
      <Header title="회사별 발주서" size={29} back={{ label: '뒤로', go: () => goBack(router, '/order') }} />
      <OfflineBand />
      <View style={{ flex: 1, backgroundColor: color.air }}>
        <Loaded query={cart}>
          {({ suppliers, dropped, orders }) => {
            const open = suppliers
              .map((s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, qty: picks[l.productId]?.supplierItemId === l.supplierItemId ? picks[l.productId]!.qty : l.qty })).filter((l) => l.qty > 0) }))
              .filter((s) => s.lines.length > 0);
            // One that did not go out is a note on the draft, as long as there is a draft to send in its place.
            const stuck = orders.filter((o) => o.state === 'unsure' || (o.state === 'failed' && !open.some((s) => s.supplierId === o.supplierId)));
            const ready = open.filter((s) => !stuck.some((o) => o.supplierId === s.supplierId));
            const later = (o: OrderNote) => open.find((s) => s.supplierId === o.supplierId)?.lines.filter((l) => !o.lines.some((x) => x.productId === l.productId)).length ?? 0;
            const gone = orders.filter((o) => o.state === 'sent' || (o.state === 'sending' && !open.some((s) => s.supplierId === o.supplierId)));
            return (
              <ScrollView contentContainerStyle={{ paddingTop: 18, paddingBottom: 40 }}>
                {dropped.length > 0 && <Txt line={1.5} style={{ marginHorizontal: 20, marginBottom: 18 }}>{`발주서에서 빠졌어요: ${dropped.map((d) => `${d.name} (${d.why})`).join(', ')}`}</Txt>}
                {stuck.map((o) => <Stuck key={o.orderId} order={o} later={later(o)} />)}
                {ready.map((s) => <Company key={s.supplierId} supplier={s} order={orders.find((o) => o.supplierId === s.supplierId && o.state !== 'sent')} />)}
                {ready.length + stuck.length === 0 && <Empty title="담은 상품이 없어요.">뒤로 가서 수량을 정해 주세요.</Empty>}
                {ready.length > 0 && <Txt tint={color.soft} line={1.5} center style={{ marginHorizontal: 24 }}>{'금액은 지난번 가격으로 계산했어요.\n실제 가격은 invoice에서 바뀔 수 있어요.'}</Txt>}
                {gone.length > 0 && (
                  <View style={styles.gone}>
                    <Title size={20} style={{ paddingHorizontal: 20, paddingVertical: 12 }}>오늘 보낸 발주서</Title>
                    {gone.map((o) => (
                      <View key={o.orderId} testID="order" style={styles.order}>
                        <Txt size={18} weight={700} style={{ flex: 1 }}>{o.supplier}</Txt>
                        <Txt tint={color.soft}>{`${o.lines.length}가지`}</Txt>
                        <Txt weight={700}>{o.state === 'sending' ? '보내는 중' : DONE[o.via]}</Txt>
                      </View>
                    ))}
                  </View>
                )}
              </ScrollView>
            );
          }}
        </Loaded>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  said: { marginTop: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: color.warnGround },
  line: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8 },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  gone: { marginTop: 28, backgroundColor: color.white },
  order: { minHeight: 56, paddingHorizontal: 20, borderTopWidth: 1, borderTopColor: color.line, flexDirection: 'row', alignItems: 'center', gap: 14 },
});
