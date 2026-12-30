import { type InvoiceView, type LineView, qtyText } from '@hana/core';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAct } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { Ask } from '../ui/Ask';
import { Icon } from '../ui/Icon';
import { Empty } from '../ui/Loaded';
import { Pill, Press, TextButton } from '../ui/Press';
import { Footer } from '../ui/Screen';
import { dayText } from '../ui/date';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';
import { AskCard } from './AskCard';
import { LineList } from './LineList';
import { PageView, Strip } from './Paper';
import { Panel } from './Panel';
import { cardsOf, nameOf, type Spot } from './questions';
import { nextOf, summary } from './rows';
import { useAnswers } from './useAnswers';

type Which = 'list' | 'asks';

const Tab = ({ name, left, on, alert, onPress }: { name: string; left: number; on: boolean; alert?: boolean; onPress: () => void }) => (
  <Press accessibilityRole="tab" aria-selected={on} accessibilityLabel={left ? `${name} ${left}` : `${name}, 다 함`} onPress={onPress} style={[styles.tab, on && { borderBottomColor: color.ink }]}>
    <Txt size={20} weight={on ? 800 : 600} tint={on ? color.ink : '#4A5F69'} numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>{name}</Txt>
    {left ? <View style={[styles.count, alert && { backgroundColor: color.yellow }]}><Txt size={17} weight={700} line={1.3}>{left}</Txt></View> : <Icon name="check" size={22} width={2.8} />}
  </Press>
);

/** What was read at the head of the paper. A wrong digit there does not show anywhere else. */
const Fact = ({ name, value, onPress }: { name: string; value: string; onPress: () => void }) => (
  <Press accessibilityLabel={`invoice ${name} ${value}, 고치기`} onPress={onPress} style={styles.fact}>
    <Txt size={18} tint={color.muted} style={{ width: 52 }}>{name}</Txt>
    <Txt size={18} weight={700} numberOfLines={1} style={{ flex: 1 }}>{value}</Txt>
    <Txt size={17} weight={600} style={{ textDecorationLine: 'underline' }}>고치기</Txt>
  </Press>
);

/** An invoice that has been read: every line next to the goods, and what is unclear apart from them. */
export function Check({ invoice: v, readAt, onDelete }: { invoice: InvoiceView; readAt: number; onDelete: () => void }) {
  const online = useOnline();
  const answering = useAnswers(v, readAt);
  const { act, say } = answering;
  const cards = cardsOf(v);
  // Whatever still has a question of its own is asked about on the other side.
  const lines = answering.lines.filter((l) => l.state !== 'ask');
  const left = lines.filter((l) => l.state === 'check').length;
  /** Nothing can be said about the goods before this is known. */
  const blocked = v.problems.includes('supplier') || v.problems.includes('duplicate');

  const [tab, setTab] = useState<Which>(blocked || (!left && cards.length) ? 'asks' : 'list');
  const [chosen, setChosen] = useState<string>();
  const [paper, setPaper] = useState<Spot | null>(null);
  const [out, setOut] = useState<LineView | null>(null);
  const now = blocked ? undefined : lines.find((l) => l.state === 'check' && l.id === chosen) ?? lines.find((l) => l.id === nextOf(lines, chosen));
  const finish = useAct(() => api.write('POST', `/api/invoices/${v.id}/finish`));

  const again = (line: LineView) => {
    act({ line: line.id, say: { again: true } });
    setTab('asks');
  };
  const press = (line: LineView) => {
    if (blocked) return setTab('asks');
    if (line.state === 'check') return setChosen(line.id);
    if (line.state === 'out') return setOut(line);
    if (line.state === 'later' || line.qty! < 0) return again(line);
    act({ open: 'came', line });
  };
  const right = () => {
    setChosen(now!.id);
    say(now!, null);
  };

  const finishRow = (
    <Footer>
      <View style={{ flex: 1, justifyContent: 'center' }}><Txt size={18} weight={700} line={1.3}>{summary(lines)}</Txt></View>
      <Pill height={62} size={21} style={{ flex: 1.2 }} busy={finish.isPending} disabled={!online || !v.canFinish} onPress={() => finish.mutate(undefined)}>입고 완료</Pill>
    </Footer>
  );
  const spot: Spot = now ? { line: now } : { page: v.pages[0]?.n ?? 1, at: 'top' };
  return (
    <>
      <View role="tablist" style={styles.tabs}>
        <Tab name="하나씩 확인" left={left} on={tab === 'list'} onPress={() => setTab('list')} />
        <Tab name="애매한 것" left={cards.length} alert on={tab === 'asks'} onPress={() => setTab('asks')} />
      </View>
      {tab === 'list' ? (
        <>
          <Strip invoice={v} spot={spot} name={now && nameOf(now)} onPress={() => setPaper(spot)} />
          <LineList lines={lines} now={now?.id} onPress={press}>
            {!v.lines.length && <Empty title="상품을 하나도 못 찾았어요">종이를 보고 직접 넣거나, 다시 찍어 주세요.</Empty>}
            {!lines.length && v.lines.length > 0 && <Txt size={18} tint={color.soft} center line={1.5} style={{ paddingTop: 28, paddingHorizontal: 24 }}>{`상품 ${v.lines.length}개는 애매한 것에서 정한 다음에 여기로 와요.`}</Txt>}
            {!blocked && (
              <View style={{ marginTop: 20, borderTopWidth: 1, borderTopColor: color.line }}>
                <Fact name="번호" value={v.number ?? '없음'} onPress={() => act({ open: 'number' })} />
                <Fact name="날짜" value={v.date ? dayText(v.date) : '못 읽음'} onPress={() => act({ open: 'date' })} />
              </View>
            )}
            <View style={styles.links}>
              {!blocked && <TextButton onPress={() => act({ open: 'add' })}>빠진 상품 넣기</TextButton>}
              {!blocked && <TextButton onPress={() => act({ open: 'company' })}>거래처 바꾸기</TextButton>}
              <TextButton tint={color.warn} onPress={onDelete}>이 invoice 지우기</TextButton>
            </View>
          </LineList>
          {now ? (
            <Footer>
              <Pill tone="light" height={62} style={{ width: 112 }} disabled={!online} onPress={() => (setChosen(now.id), act({ open: 'came', line: now }))}>달라요</Pill>
              <Pill height={62} size={21} style={{ flex: 1 }} disabled={!online} onPress={right}>{`${qtyText(now.qty!, now.unit!)} 맞아요`}</Pill>
            </Footer>
          ) : cards.length ? (
            <Footer><Pill height={62} size={20} style={{ flex: 1 }} onPress={() => setTab('asks')}>{`애매한 것 ${cards.length}개 보기`}</Pill></Footer>
          ) : finishRow}
        </>
      ) : cards[0] ? (
        <AskCard key={cards[0].key} invoice={v} card={cards[0]} answering={{ ...answering, act: (what) => ('open' in what && what.open === 'delete' ? onDelete() : act(what)) }} onPaper={setPaper} />
      ) : (
        <>
          <View style={styles.none}>
            <View style={styles.round}><Icon name="check" size={42} width={2.8} tint={color.white} /></View>
            <Title size={27} center style={{ marginTop: 18 }}>애매한 것을 다 봤어요</Title>
          </View>
          {left ? <Footer><Pill height={62} size={20} style={{ flex: 1 }} onPress={() => setTab('list')}>{`하나씩 확인, ${left}개 남음`}</Pill></Footer> : finishRow}
        </>
      )}
      <Panel invoice={v} answering={answering} />
      {paper && <PageView invoice={v} spot={paper} onRemove={(n) => (setPaper(null), act({ without: n }))} onClose={() => setPaper(null)} />}
      {out && (
        <Ask title={`${nameOf(out)}, 왔어요?`} yes="네, 왔어요" disabled={!online} onYes={() => (act({ line: out.id, say: { fix: { out: false } } }), setOut(null))} onClose={() => setOut(null)}>
          invoice에 품절로 적혀 있어서 재고에 안 넣어요. 물건이 왔으면 알려 주세요.
        </Ask>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', paddingHorizontal: 8, backgroundColor: color.white },
  tab: { flex: 1, minHeight: 50, paddingHorizontal: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderBottomWidth: 4, borderBottomColor: 'transparent' },
  count: { minWidth: 28, height: 28, paddingHorizontal: 8, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: color.air },
  fact: { minHeight: 56, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: color.line },
  links: { paddingTop: 16, paddingBottom: 120, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  none: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, backgroundColor: color.air },
  round: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: color.ink },
});
