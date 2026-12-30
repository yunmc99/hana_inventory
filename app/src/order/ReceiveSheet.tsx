import { type ComingLine, parseCount, qtyText } from '@hana/core';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useAct } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { ProductPicture } from '../art/ProductPicture';
import { Pill, TextButton } from '../ui/Press';
import { OfflineBand, Problem } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { color, face } from '../ui/theme';
import { useToast } from '../ui/Toast';
import { Title, Txt } from '../ui/Txt';
import { Stepper } from './Stepper';

export type WaitingLine = Omit<ComingLine, 'qty'>;
type Received = { lineId: string; qty: number; perBox?: number };

/** Takes back what was last said about these lines. */
const useReopen = () => {
  const toast = useToast();
  return useAct((lineIds: string[]) => api.write('POST', '/api/orders/reopen', { lineIds }), { done: () => toast.show('되돌림') });
};

/** What came without an invoice, line by line. The rest goes on waiting. */
export function ReceiveSheet({ supplier, lines, onClose }: { supplier: string; lines: WaitingLine[]; onClose: () => void }) {
  const toast = useToast();
  const online = useOnline();
  const reopen = useReopen();
  const [came, setCame] = useState<Record<string, number>>({});
  const [boxes, setBoxes] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState<WaitingLine | null>(null);

  const save = useAct((received: Received[]) => api.write('POST', '/api/orders/receive', { lines: received }), {
    quiet: true,
    done: (_, received) => {
      onClose();
      toast.show(`${supplier} ${received.length}가지 받음`, () => reopen.mutate(received.map((l) => l.lineId)));
    },
  });
  const giveUp = useAct(({ line, how }: { line: WaitingLine; how: 'out' | 'close' }) => api.write('POST', `/api/orders/lines/${line.lineId}/${how}`), {
    quiet: true,
    done: (_, { line, how }) => {
      setAsking(null);
      if (lines.length === 1) onClose();
      toast.show(`${line.name} ${how === 'out' ? '품절로 적음' : '그만 기다림'}`, () => reopen.mutate([line.lineId]));
    },
  });

  const change = (next: () => void) => {
    next();
    setProblem(null);
    save.reset();
  };
  function store() {
    const received: Received[] = [];
    for (const l of lines) {
      const qty = came[l.lineId] ?? l.left;
      if (!qty) continue;
      const perBox = l.unit === 'box' && l.perBox === null ? parseCount(boxes[l.lineId] ?? '') : undefined;
      if (perBox === null || perBox === 0) return setProblem(`${l.name}, 1박스에 몇 개인지 적어 주세요.`);
      received.push({ lineId: l.lineId, qty, ...(perBox && { perBox }) });
    }
    if (!received.length) return setProblem('받은 개수를 넣어 주세요.');
    save.mutate(received);
  }

  // One panel whose content changes: a phone cannot open a second one while the first is closing.
  if (asking)
    return (
      <Sheet label={`${asking.name}, 그만 기다릴까요?`} onClose={() => (setAsking(null), giveUp.reset())}>
        <Title size={25} style={{ marginBottom: 8 }}>{asking.name}, 그만 기다릴까요?</Title>
        <Txt size={18} tint={color.soft} line={1.55} style={{ marginBottom: 14 }}>오는 중에서 빠져요. 아직 부족하면 부족한 상품에 다시 떠요.</Txt>
        <Problem>{giveUp.error?.message}</Problem>
        <OfflineBand />
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
          <Pill tone="light" style={{ flex: 1 }} disabled={!online || giveUp.isPending} onPress={() => giveUp.mutate({ line: asking, how: 'close' })}>그만 기다리기</Pill>
          <Pill style={{ flex: 1 }} disabled={!online || giveUp.isPending} onPress={() => giveUp.mutate({ line: asking, how: 'out' })}>품절이래요</Pill>
        </View>
      </Sheet>
    );
  return (
    <Sheet label={`${supplier}, 받은 개수`} onClose={onClose} pad={false}>
      <View style={{ paddingTop: 22, paddingHorizontal: 20, paddingBottom: 12 }}>
        <Title size={25}>{supplier}, 받은 개수</Title>
        <Txt size={18} tint={color.soft}>재고만 늘어요. 가격은 그대로예요.</Txt>
      </View>
      <OfflineBand />
      <Problem>{problem ?? save.error?.message}</Problem>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
        {lines.map((l) => (
          <View key={l.lineId} style={styles.line}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 48, alignItems: 'center' }}><ProductPicture product={{ ...l, id: l.productId }} width={42} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt size={18} weight={700} line={1.3}>{l.name}</Txt>
                <Txt size={16} tint={color.soft}>{qtyText(l.left, l.unit)} 기다리는 중</Txt>
              </View>
              <Stepper name={l.name} qty={came[l.lineId] ?? l.left} unit={l.unit} none="안 옴" stored={false} onChange={(n) => change(() => setCame({ ...came, [l.lineId]: n }))} />
            </View>
            <View style={{ minHeight: 48, paddingLeft: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              {l.unit === 'box' && l.perBox === null ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Txt tint={color.soft}>1박스에</Txt>
                  <TextInput
                    accessibilityLabel={`${l.name} 1박스에 몇 개`}
                    value={boxes[l.lineId] ?? ''}
                    onChangeText={(text) => change(() => setBoxes({ ...boxes, [l.lineId]: text }))}
                    inputMode="numeric"
                    maxLength={6}
                    maxFontSizeMultiplier={1.3}
                    style={styles.input}
                  />
                  <Txt tint={color.soft}>개</Txt>
                </View>
              ) : (
                <Txt tint={color.soft}>{l.unit === 'box' ? `1박스에 ${l.perBox}개` : ''}</Txt>
              )}
              <TextButton label={`${l.name} 안 와요`} tint={color.soft} onPress={() => setAsking(l)}>안 와요</TextButton>
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={{ paddingTop: 14, paddingHorizontal: 20, paddingBottom: 22 }}>
        <Pill busy={save.isPending} disabled={!online} onPress={store}>재고에 넣기</Pill>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  line: { paddingTop: 10, paddingLeft: 14, paddingRight: 14, borderTopWidth: 1, borderTopColor: color.line },
  input: { width: 64, height: 40, padding: 0, borderBottomWidth: 2, borderBottomColor: color.ink, color: color.ink, textAlign: 'center', fontFamily: face(700), fontSize: 19 },
});
