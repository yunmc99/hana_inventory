import type { InvoiceView, LineView, Unit } from '@hana/core';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useAct } from '../api/hooks';
import { sameId } from '../api/sameId';
import { api, useOnline } from '../api/session';
import { Line } from '../ui/Line';
import { Option } from '../ui/Option';
import { Pill, Press, TextButton } from '../ui/Press';
import { OfflineBand, Problem } from '../ui/Screen';
import { color } from '../ui/theme';
import { useToast } from '../ui/Toast';
import { Title, Txt } from '../ui/Txt';
import { fits, type Form, formOf, qtyOf, read } from './fix';
import { CutOuts } from './Paper';
import { nameOf, type NewLine, oneOf } from './questions';

const UNITS: [Unit, string][] = [['box', '박스'], ['each', '낱개'], ['lb', '파운드']];

type Props = { invoice: InvoiceView; /** The line to put right. Without one a new line is added. */ line?: LineView; start?: NewLine; onDone: () => void; onClose: () => void };

/** What the paper says, typed by a person: for a line that was read wrong, or was not found at all. */
export function FixSheet({ invoice, line, start, onDone, onClose }: Props) {
  const online = useOnline();
  const toast = useToast();
  const [form, setForm] = useState<Form>(() => (line ? formOf(line) : formOf({ code: null, name: start?.name ?? '', qty: start?.qty ?? 1, unit: start?.unit ?? 'box', unitPrice: null, amount: null })));
  const [problem, setProblem] = useState<string | null>(null);
  const [idOf] = useState(() => sameId());
  const url = `/api/invoices/${invoice.id}/lines`;
  const change = (part: Partial<Form>) => {
    setForm((now) => ({ ...now, ...part }));
    setProblem(null);
    save.reset();
  };
  const save = useAct((body: object) => api.write('POST', line ? `${url}/${line.id}` : url, body, line ? undefined : idOf(body)), { quiet: true, done: onDone });
  const back = useAct(() => api.write('POST', `${url}/${line!.id}`, { again: true }), { done: () => toast.show('다시 넣음') });
  const drop = useAct(() => api.write('POST', `${url}/${line!.id}`, { drop: true }), {
    quiet: true,
    done: () => {
      onDone();
      toast.show('목록에서 뺌', invoice.state === 'checking' ? () => back.mutate(undefined) : undefined);
    },
  });
  const press = () => {
    const typed = read(form);
    if ('problem' in typed) return setProblem(typed.problem);
    const { code, ...numbers } = typed.fix;
    if (line) return save.mutate({ fix: typed.fix });
    if (!form.name.trim()) return setProblem('이름을 넣어 주세요');
    save.mutate({ code, name: form.name.trim(), ...numbers });
  };

  const one = oneOf(form.unit);
  const qty = qtyOf(form.qty);
  const step = (by: number, sign: string, what: string) => (
    <Press accessibilityLabel={`${one} ${what}`} onPress={() => change({ qty: String((qty ?? 0) + by || by) })} style={styles.step}>
      <Txt size={26} weight={600} line={1.1}>{sign}</Txt>
    </Press>
  );
  const sum = fits(form);
  return (
    <>
      <ScrollView keyboardShouldPersistTaps="handled">
        <View style={{ paddingTop: 22, paddingHorizontal: 20, paddingBottom: 12, gap: 10 }}>
          <Title size={25}>{line ? nameOf(line) : '빠진 상품 넣기'}</Title>
          {line ? <CutOuts invoice={invoice} line={line} /> : <Txt size={18} tint={color.soft}>종이에 있는데 목록에 없는 상품을 넣어요.</Txt>}
        </View>
        <Problem>{problem ?? save.error?.message ?? drop.error?.message}</Problem>
        <OfflineBand />
        <View style={{ borderTopWidth: 1, borderTopColor: color.line }}>
          <Line label="상품코드" labelWidth={104} value={form.code} onChangeText={(code) => change({ code })} autoCapitalize="characters" autoCorrect={false} maxLength={40} placeholder="없으면 비워 두세요" />
          {!line && <Line label="이름" labelWidth={104} value={form.name} onChangeText={(name) => change({ name })} maxLength={200} placeholder="invoice에 적힌 이름" />}
          <View role="radiogroup" aria-label="단위" style={styles.units}>
            <Txt tint={color.muted} style={{ width: 64 }}>단위</Txt>
            {UNITS.map(([unit, name]) => <Option key={unit} on={form.unit === unit} onPress={() => change({ unit })}>{name}</Option>)}
          </View>
          <Line label="수량" labelWidth={104} value={form.qty} onChangeText={(text) => change({ qty: text })} inputMode={form.unit === 'lb' ? 'decimal' : 'numeric'} maxLength={10} right={<View style={{ flexDirection: 'row', gap: 8, marginRight: 8 }}>{step(-1, '−', '빼기')}{step(1, '+', '더하기')}</View>} />
          <Line label={`${one} 가격`} labelWidth={104} value={form.price} onChangeText={(price) => change({ price })} inputMode="decimal" maxLength={12} placeholder="예: 24.00" />
          {line && <Line label="금액" labelWidth={104} value={form.amount} onChangeText={(amount) => change({ amount })} inputMode="decimal" maxLength={12} placeholder="이 줄을 모두 더한 값" />}
        </View>
        {sum && (
          <View aria-live="polite" style={{ paddingTop: 12, paddingHorizontal: 20 }}>
            <Txt size={18} line={1.45}>{sum.text}</Txt>
            {sum.ok !== null && <Txt size={18} weight={700} tint={sum.ok ? color.ink : color.low}>{sum.ok ? '맞아요' : '아직 안 맞아요'}</Txt>}
          </View>
        )}
        {line && <TextButton style={{ alignSelf: 'center', marginTop: 8 }} onPress={() => drop.mutate(undefined)}>상품이 적힌 줄이 아니에요</TextButton>}
      </ScrollView>
      <View style={styles.foot}>
        <Pill tone="light" height={60} onPress={onClose} style={{ width: 112 }}>취소</Pill>
        <Pill height={60} style={{ flex: 1 }} busy={save.isPending || drop.isPending} disabled={!online} onPress={press}>{line ? '저장' : '넣기'}</Pill>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  units: { minHeight: 64, paddingLeft: 20, paddingRight: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, borderBottomWidth: 1, borderBottomColor: color.line },
  step: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: color.air },
  foot: { flexDirection: 'row', gap: 10, paddingTop: 14, paddingHorizontal: 20, paddingBottom: 20 },
});
