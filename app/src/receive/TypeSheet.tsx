import { type InvoiceView, type LineView, parseCount, toMoney } from '@hana/core';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useAct } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { Pill } from '../ui/Press';
import { OfflineBand } from '../ui/Screen';
import { color, face } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';
import { nameOf } from './questions';
import { dayOf } from './rows';

export type What = { open: 'perBox'; line: LineView } | { open: 'date' | 'number' | 'total' };

type Ask = { title: string; boxes: { label: string; unit?: string; keys: 'numeric' | 'decimal' | 'text'; most: number; start?: string }[]; wrong: string; body: (typed: string[]) => object | null };

/** null in the place of an answer: what was typed cannot be it. */
function askOf(what: What, { number, date }: Pick<InvoiceView, 'number' | 'date'>): Ask {
  if (what.open === 'perBox') {
    const read = ([text]: string[]) => parseCount(text!);
    return { title: `${nameOf(what.line)}, 1박스에 몇 개예요?`, boxes: [{ label: '1박스 개수', unit: '개', keys: 'numeric', most: 7 }], wrong: '1 이상 숫자로 넣어 주세요', body: (typed) => (read(typed) ? { answer: 'per_box', value: read(typed) } : null) };
  }
  if (what.open === 'date') {
    const [month, day] = date ? date.split('-').slice(1).map((part) => String(Number(part))) : [];
    return {
      title: 'invoice 날짜가 언제예요?',
      boxes: [{ label: '월', unit: '월', keys: 'numeric', most: 2, start: month }, { label: '일', unit: '일', keys: 'numeric', most: 2, start: day }],
      wrong: '없는 날짜예요. 다시 봐 주세요',
      body: ([month, day]) => ((value) => (value === null ? null : { kind: 'date', value }))(dayOf(month!, day!)),
    };
  }
  if (what.open === 'number') return { title: 'invoice 번호를 넣어 주세요', boxes: [{ label: 'invoice 번호', keys: 'text', most: 40, start: number ?? '' }], wrong: '번호를 넣어 주세요', body: ([text]) => (text!.trim() ? { kind: 'number', value: text!.trim() } : null) };
  return { title: 'invoice 합계가 얼마예요?', boxes: [{ label: 'invoice 합계', unit: '달러', keys: 'decimal', most: 12 }], wrong: '숫자로 넣어 주세요', body: ([text]) => ((value) => (value === null ? null : { kind: 'total', value }))(toMoney(text!)) };
}

/** One small thing to read off the paper or the box and type. */
export function TypeSheet({ invoice, what, onClose }: { invoice: InvoiceView; what: What; onClose: () => void }) {
  const online = useOnline();
  const { title, boxes, wrong, body } = askOf(what, invoice);
  const [typed, setTyped] = useState(boxes.map((b) => b.start ?? ''));
  const [problem, setProblem] = useState<string | null>(null);
  const url = `/api/invoices/${invoice.id}`;
  const save = useAct((answer: object) => api.write('POST', 'line' in what ? `${url}/lines/${what.line.id}` : `${url}/problem`, answer), { quiet: true, done: onClose });
  const press = () => {
    const answer = body(typed);
    if (answer) save.mutate(answer);
    else setProblem(wrong);
  };
  return (
    <View style={{ paddingTop: 22, paddingHorizontal: 20, paddingBottom: 22 }}>
      <Title size={25} style={{ marginBottom: 16 }}>{title}</Title>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {boxes.map(({ label, unit, keys, most }, i) => (
          <View key={label} style={styles.box}>
            <TextInput
              accessibilityLabel={label}
              value={typed[i]}
              onChangeText={(text) => {
                setTyped((all) => all.map((t, at) => (at === i ? text : t)));
                setProblem(null);
                save.reset();
              }}
              autoFocus={i === 0}
              inputMode={keys}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={most}
              maxFontSizeMultiplier={1.2}
              returnKeyType="done"
              onSubmitEditing={press}
              style={styles.input}
            />
            {!!unit && <Txt size={20} weight={600}>{unit}</Txt>}
          </View>
        ))}
      </View>
      {!!(problem ?? save.error) && <Txt role="alert" weight={600} tint={color.warn} style={{ marginTop: 10, marginHorizontal: 4 }}>{problem ?? save.error!.message}</Txt>}
      <View style={{ marginTop: 10, marginHorizontal: -20 }}><OfflineBand /></View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
        <Pill tone="light" height={60} onPress={onClose} style={{ width: 112 }}>취소</Pill>
        <Pill height={60} style={{ flex: 1 }} busy={save.isPending} disabled={!online} onPress={press}>저장</Pill>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, height: 64, paddingHorizontal: 22, borderRadius: 32, backgroundColor: color.air, flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: { flex: 1, minWidth: 0, height: 60, padding: 0, color: color.ink, fontFamily: face(700), fontSize: 26 },
});
