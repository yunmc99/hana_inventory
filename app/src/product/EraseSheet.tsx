import { countText, eun, type ProductRecords, type ProductRow, type TidyResult } from '@hana/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAct } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { ProductPicture } from '../art/ProductPicture';
import { Ask } from '../ui/Ask';
import { Icon } from '../ui/Icon';
import { Loaded } from '../ui/Loaded';
import { Press } from '../ui/Press';
import { Sheet } from '../ui/Sheet';
import { color } from '../ui/theme';
import { Txt } from '../ui/Txt';

/** What happened to the products. `undo` puts back those that are no longer sold; a deleted one is gone. */
export interface Ended {
  erased: number;
  stopped: number;
  undo: string | null;
}
type Props = { products: ProductRow[]; onDone: (done: Ended) => void; onClose: () => void };

const recordsText = ({ orders, invoices }: ProductRecords) => [orders && `발주 ${orders}번`, invoices && `입고 ${invoices}번`].filter(Boolean).join(', ');
const stockLeft = (stock: number | null) => (stock === null ? '재고 미확인' : stock ? `${countText(stock)}개 남아 있음` : '남은 것 없음');

/** Says what will be deleted for good and what cannot be, because an order or an invoice speaks of it. */
export function EraseSheet({ products, onDone, onClose }: Props) {
  const ids = products.map((p) => p.id);
  // Never an old answer: another phone may have ordered it a moment ago.
  const records = useQuery({ queryKey: ['records', ids], queryFn: () => api.write<ProductRecords[]>('POST', '/api/products/records', { ids }), gcTime: 0 });
  if (records.data) return <Question products={products} records={records.data} onDone={onDone} onClose={onClose} />;
  return <Sheet label="완전 삭제" onClose={onClose}><View style={{ minHeight: 220 }}><Loaded query={records}>{() => null}</Loaded></View></Sheet>;
}

function Question({ products, records, onDone, onClose }: Props & { records: ProductRecords[] }) {
  const online = useOnline();
  const [stopRest, setStopRest] = useState(true);
  const spoken = new Map(records.map((r) => [r.id, r]));
  const free = products.filter((p) => !spoken.has(p.id));
  const kept = products.filter((p) => spoken.has(p.id));
  const selling = kept.filter((p) => !p.stoppedAt);
  const only = products.length === 1 ? products[0]! : null;
  const done = (what: Partial<Ended>) => {
    onClose();
    onDone({ erased: 0, stopped: 0, undo: null, ...what });
  };
  const erase = useAct(() => api.write<Pick<Ended, 'erased' | 'stopped'>>('POST', '/api/products/erase', { ids: products.map((p) => p.id), stopRest: stopRest && selling.length > 0 }), { done });
  const stop = useAct(() => api.write<TidyResult>('POST', '/api/products/stop', { ids: selling.map((p) => p.id) }), { done: ({ n, undo }) => done({ stopped: n, undo }) });

  if (!free.length) {
    const told = [records.some((r) => r.invoices) && 'invoice', records.some((r) => r.orders) && '발주'].filter(Boolean)[0];
    const title = `${only ? eun(only.name) : `고른 ${countText(kept.length)}가지는`} 완전히 지울 수 없어요`;
    return (
      <Ask title={title} yes={selling.length ? '판매 중지하기' : '확인'} no={selling.length ? '취소' : null} busy={stop.isPending} disabled={!online && selling.length > 0} onYes={() => (selling.length ? stop.mutate(undefined) : onClose())} onClose={onClose}>
        <List title="기록이 있어서 못 지워요" products={kept} text={(p) => recordsText(spoken.get(p.id)!)} />
        <Txt size={18} tint={color.soft} line={1.55}>
          지우면 지난 {told}와 가격 기록이 안 맞게 돼요. {selling.length ? '판매 중지하면 목록에서는 똑같이 사라져요.' : '이미 판매를 중지해서 목록에는 안 나와요.'}
        </Txt>
      </Ask>
    );
  }
  return (
    <Ask tone="warn" title={only ? `${only.name} 완전히 지울까요?` : `${countText(free.length)}가지를 완전히 지울까요?`} yes={only ? '완전 삭제' : `${countText(free.length)}가지 완전 삭제`} busy={erase.isPending} disabled={!online} onYes={() => erase.mutate(undefined)} onClose={onClose}>
      <List title="완전히 지워져요" products={free} text={(p) => stockLeft(p.stock)} />
      {kept.length > 0 && <List title="기록이 있어서 못 지워요" products={kept} most={2} text={(p) => recordsText(spoken.get(p.id)!)} />}
      {selling.length > 0 && (
        <Press accessibilityRole="checkbox" aria-checked={stopRest} accessibilityLabel={`이 ${countText(selling.length)}가지는 판매 중지할게요`} onPress={() => setStopRest(!stopRest)} style={styles.check}>
          <View style={[styles.box, stopRest && { backgroundColor: color.ink }]}>{stopRest && <Icon name="check" size={20} width={3} tint={color.white} />}</View>
          <Txt size={18} weight={700} style={{ flex: 1 }}>이 {countText(selling.length)}가지는 판매 중지할게요</Txt>
        </Press>
      )}
      <Txt size={18} tint={color.soft} line={1.55}>되돌릴 수 없어요. 거래처 표에서 가져온 가격도 같이 지워져요.</Txt>
    </Ask>
  );
}

const List = ({ title, products, text, most = 3 }: { title: string; products: ProductRow[]; text: (p: ProductRow) => string; most?: number }) => (
  <View style={{ marginHorizontal: -20, marginBottom: 10 }}>
    <View style={styles.band}><Txt size={18} weight={800}>{title}</Txt></View>
    {products.slice(0, most).map((p) => (
      <View key={p.id} style={styles.row}>
        <View style={{ width: 40, alignItems: 'center' }}><ProductPicture product={p} width={32} /></View>
        <Txt size={18} weight={700} numberOfLines={2} style={{ flex: 1 }}>{p.name}{!!p.size && <Txt size={18} tint={color.muted}> {p.size}</Txt>}</Txt>
        <Txt tint={color.soft}>{text(p)}</Txt>
      </View>
    ))}
    {products.length > most && <Txt tint={color.soft} style={{ marginHorizontal: 20, marginTop: 4 }}>외 {countText(products.length - most)}가지</Txt>}
  </View>
);

const styles = StyleSheet.create({
  band: { minHeight: 42, paddingHorizontal: 20, justifyContent: 'center', backgroundColor: color.air },
  row: { minHeight: 54, paddingVertical: 4, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 12 },
  check: { minHeight: 52, marginBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 12 },
  box: { width: 30, height: 30, borderRadius: 8, borderWidth: 2, borderColor: color.ink, alignItems: 'center', justifyContent: 'center' },
});
