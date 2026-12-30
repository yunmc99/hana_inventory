import { countText, formatMoney, type InvoiceView } from '@hana/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useAct } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { ProductPicture } from '../art/ProductPicture';
import { Ask } from '../ui/Ask';
import { Icon } from '../ui/Icon';
import { Pill, Press, TextButton } from '../ui/Press';
import { Footer, Header, OfflineBand } from '../ui/Screen';
import { Shade } from '../ui/Shade';
import { color } from '../ui/theme';
import { useToast } from '../ui/Toast';
import { Title, Txt } from '../ui/Txt';
import { AskCard } from './AskCard';
import { PageView } from './Paper';
import { Panel } from './Panel';
import { cardsOf, type Spot } from './questions';
import { leftOut, priceStep } from './rows';
import { useAnswers } from './useAnswers';

const AIR = 104;

/** What an invoice changed: the goods on the shelf, their prices, and what did not go in. */
export function Done({ invoice: v, readAt, back }: { invoice: InvoiceView; readAt: number; back: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const answering = useAnswers(v, readAt);
  const [asking, setAsking] = useState<string | null>(null);
  const [paper, setPaper] = useState<Spot | null>(null);
  const [undoing, setUndoing] = useState(false);
  const undo = useAct(() => api.write<{ zeroed: string[] }>('POST', `/api/invoices/${v.id}/cancel`), {
    done: ({ zeroed }) => toast.show(`입고 취소함, 재고와 가격 되돌림${zeroed.length ? `. ${zeroed.join(', ')} 재고는 그 사이에 줄어서 0개로 두었어요` : ''}`),
  });

  const panels = (
    <>
      <Panel invoice={v} answering={answering} />
      {paper && <PageView invoice={v} spot={paper} onClose={() => setPaper(null)} />}
    </>
  );
  // A line that was put off is decided here, and goes into the stock right then.
  const card = asking && cardsOf(v).find((c) => c.key === 'counted' || (c.spot && 'line' in c.spot && c.spot.line.id === asking));
  if (card)
    return (
      <>
        <Header title="마저 정하기" size={26} back={{ label: '뒤로', go: () => setAsking(null) }} />
        <OfflineBand />
        <AskCard key={card.key} invoice={v} card={card} answering={answering} onPaper={setPaper} />
        {panels}
      </>
    );

  const { stock, prices } = v.done!;
  const rest = leftOut(v);
  const pieces = stock.reduce((n, s) => n + s.add, 0);
  const pictures = new Map(v.lines.flatMap((l) => (l.product ? [[l.product.id, l.product] as const] : [])));
  return (
    <>
      <Header title="입고했어요" size={29} back={{ label: '뒤로', go: back }}>
        <Txt line={1.5} tint={color.soft} style={{ paddingHorizontal: 20 }}>{`${v.supplier?.name ?? 'invoice'}, ${stock.length ? `${countText(stock.length)}가지 ${countText(pieces)}개를 재고에 넣었어요.` : '재고에 넣은 것이 없어요.'}`}</Txt>
      </Header>
      <OfflineBand />
      <ScrollView style={{ flex: 1, backgroundColor: color.air }}>
        {stock.length > 0 && (
          <View style={{ backgroundColor: color.white }}>
            <View style={styles.air}><Shade height={20} /></View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10 }}>
              {stock.map((s) => (
                <Press key={s.productId} testID="landed" accessibilityLabel={`${s.name}, ${s.add < 0 ? `${countText(-s.add)}개 뺌` : `${countText(s.add)}개 넣음`}, 재고 ${countText(s.after)}개`} onPress={() => router.push(`/product/${s.productId}`)} style={{ width: 96, alignItems: 'center' }}>
                  <View style={{ height: AIR, justifyContent: 'flex-end' }}>{pictures.has(s.productId) && <ProductPicture product={pictures.get(s.productId)!} width={66} />}</View>
                  <View style={{ paddingTop: 8, paddingBottom: 14, paddingHorizontal: 3, alignItems: 'center' }}>
                    <Txt size={25} weight={800} line={1.15} numberOfLines={1} adjustsFontSizeToFit>{countText(s.after)}</Txt>
                    <Txt weight={700} tint="#7A4A12">{s.add < 0 ? `−${countText(-s.add)}` : `+${countText(s.add)}`}</Txt>
                    <Txt size={16} tight={4} line={1.3} center numberOfLines={2}>{s.name}</Txt>
                  </View>
                </Press>
              ))}
            </ScrollView>
          </View>
        )}
        {prices.length > 0 && (
          <View style={styles.part}>
            <Title size={20}>{`개당 가격이 바뀐 상품 ${prices.length}`}</Title>
            {prices.map((p, i) => {
              const { text, up } = priceStep(p.before, p.after);
              return (
                <View key={i} testID="price" style={styles.row}>
                  <Txt size={18} weight={600} numberOfLines={2} style={{ flex: 1 }}>{p.name}</Txt>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Txt size={18} weight={700} line={1.35}>
                      <Txt size={16} tint={color.muted} style={{ textDecorationLine: 'line-through' }}>{formatMoney(p.before)}</Txt>
                      {` ${formatMoney(p.after)}`}
                    </Txt>
                    <Txt size={16} weight={600} line={1.35} tint={up ? color.low : color.blue}>{`${p.unit === 'box' ? '1박스에 ' : p.unit === 'lb' ? '1파운드에 ' : ''}${text}`}</Txt>
                  </View>
                </View>
              );
            })}
          </View>
        )}
        {rest.length > 0 && (
          <View style={styles.part}>
            <Title size={20}>재고에 안 넣은 것</Title>
            {rest.map(({ key, name, note, line }) => {
              const words = (
                <>
                  <Txt size={18} weight={600} numberOfLines={2} style={{ flex: 1 }}>{name}</Txt>
                  <Txt tint={line ? color.ink : color.soft} weight={line ? 700 : 500} style={[{ flexShrink: 1, maxWidth: '58%', textAlign: 'right' }, !!line && { textDecorationLine: 'underline' }]}>{note}</Txt>
                </>
              );
              return line ? (
                <Press key={key} testID="left-out" accessibilityLabel={`${name}, ${note}`} onPress={() => setAsking(line)} style={styles.row}>{words}<Icon name="next" size={24} tint={color.muted} /></Press>
              ) : (
                <View key={key} testID="left-out" style={styles.row}>{words}</View>
              );
            })}
          </View>
        )}
        <TextButton style={{ alignSelf: 'center', marginVertical: 12 }} onPress={() => setPaper({ page: v.pages[0]?.n ?? 1, at: 'top' })}>invoice 보기</TextButton>
      </ScrollView>
      <Footer>
        <Pill tone="light" style={{ width: 128 }} disabled={!online} onPress={() => setUndoing(true)}>입고 취소</Pill>
        <Pill style={{ flex: 1 }} onPress={() => router.dismissTo('/')}>대시보드로</Pill>
      </Footer>
      {panels}
      {undoing && (
        <Ask title="입고를 취소할까요?" yes="되돌리기" tone="warn" busy={undo.isPending} disabled={!online} onYes={() => undo.mutate(undefined)} onClose={() => setUndoing(false)}>
          재고와 가격이 입고하기 전으로 돌아가요. 확인한 것은 그대로 있어서 고치고 다시 넣을 수 있어요.
        </Ask>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  air: { position: 'absolute', top: 0, left: 0, right: 0, height: AIR, backgroundColor: color.air },
  part: { marginTop: 8, paddingTop: 14, paddingBottom: 6, paddingHorizontal: 20, gap: 4, backgroundColor: color.white },
  row: { minHeight: 56, paddingVertical: 6, borderTopWidth: 1, borderTopColor: color.line, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
