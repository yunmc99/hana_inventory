import type { InvoiceView, LineView, ProductRow } from '@hana/core';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useAct, useSimilar } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { ProductPicture } from '../art/ProductPicture';
import { leftText } from '../order/words';
import { SearchBar } from '../stock/SearchBar';
import { useFound } from '../stock/SearchList';
import { Pill, Press, TextButton } from '../ui/Press';
import { OfflineBand, Problem } from '../ui/Screen';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';
import { CutOuts } from './Paper';
import type { Say } from './questions';

const Choice = ({ product: p, on, onPress }: { product: ProductRow; on: boolean; onPress: () => void }) => (
  <Press accessibilityRole="radio" accessibilityLabel={[p.name, p.size, leftText(p.stock)].filter(Boolean).join(', ')} aria-checked={on} onPress={onPress} style={[styles.row, on && { backgroundColor: color.air }]}>
    <View style={[styles.dot, on && styles.on]} />
    <View style={{ width: 46, alignItems: 'center' }}><ProductPicture product={p} width={40} /></View>
    <View style={{ flex: 1, minWidth: 0 }}>
      <Txt size={18} weight={700} line={1.3} numberOfLines={2}>{p.name}</Txt>
      <Txt size={16} tint={color.soft} line={1.3}>{[p.size, leftText(p.stock)].filter(Boolean).join(', ')}</Txt>
    </View>
  </Press>
);

const MOST = 20;

type Props = { invoice: InvoiceView; line: LineView; /** What to look for first. */ start?: string; onNew?: () => void; onDone: () => void; onClose: () => void };

/** Which product the shop has already is on this line. From then on the company's code means that product. */
export function BindSheet({ invoice, line, start = '', onNew, onDone, onClose }: Props) {
  const online = useOnline();
  const [text, setText] = useState(start);
  const [picked, setPicked] = useState<ProductRow | null>(null);
  const found = useFound(text);
  const like = invoice.asks.find((a) => a.kind === 'unknown' && a.lineId === line.id)?.like.map((l) => l.product) ?? [];
  const similar = useSimilar(line.name, line.size ?? '').data ?? [];
  const guesses = [...new Map([...like, ...similar].map((p) => [p.id, p])).values()].filter((p) => p.id !== line.product?.id);
  const typing = !!text.trim();
  const shown = typing ? (found.query.data ?? []).slice(0, MOST) : guesses.slice(0, 5);
  const save = useAct((say: Say) => api.write('POST', `/api/invoices/${invoice.id}/lines/${line.id}`, say), { quiet: true, done: onDone });
  const chosen = picked && shown.some((p) => p.id === picked.id) ? picked : null;
  return (
    <>
      <View style={{ paddingTop: 22, paddingHorizontal: 20, gap: 10 }}>
        <Title size={25}>어느 상품이에요?</Title>
        <CutOuts invoice={invoice} line={line} />
      </View>
      <View style={{ paddingVertical: 8 }}><SearchBar value={text} onChange={setText} /></View>
      <Problem>{save.error?.message}</Problem>
      <OfflineBand />
      <ScrollView keyboardShouldPersistTaps="handled" role="radiogroup" aria-label="상품" style={{ minHeight: 120 }}>
        {shown.map((p) => <Choice key={p.id} product={p} on={p.id === chosen?.id} onPress={() => (setPicked(p), save.reset())} />)}
        {!shown.length && <Txt size={18} tint={color.soft} center style={{ paddingVertical: 24, paddingHorizontal: 20 }}>{typing ? (found.query.data ? '찾는 상품이 없어요' : '찾는 중') : '이름이나 바코드로 찾아 주세요'}</Txt>}
      </ScrollView>
      <View style={styles.links}>
        {onNew && <TextButton onPress={onNew}>새 상품으로 추가</TextButton>}
        <TextButton onPress={() => save.mutate({ supply: true })}>팔지 않는 소모품</TextButton>
      </View>
      <View style={styles.foot}>
        <Pill tone="light" height={60} onPress={onClose} style={{ width: 112 }}>취소</Pill>
        <Pill height={60} style={{ flex: 1 }} busy={save.isPending} disabled={!online || !chosen} onPress={() => save.mutate({ bind: chosen!.id })}>묶기</Pill>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 66, paddingVertical: 6, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 12 },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#7E9097', backgroundColor: color.white },
  on: { borderWidth: 7, borderColor: color.ink },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', borderTopWidth: 1, borderTopColor: color.line },
  foot: { flexDirection: 'row', gap: 10, paddingTop: 4, paddingHorizontal: 20, paddingBottom: 20 },
});
