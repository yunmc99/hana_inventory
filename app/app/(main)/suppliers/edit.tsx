import { type StopPreview, type SupplierDetail, type SupplierInput } from '@hana/core';
import { useQuery } from '@tanstack/react-query';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useAct, useSupplier } from '../../../src/api/hooks';
import { sameId } from '../../../src/api/sameId';
import { api, useOnline } from '../../../src/api/session';
import { changes } from '../../../src/product/values';
import { EMPTY, type Form, formOf, read } from '../../../src/supplier/form';
import { AboveKeys } from '../../../src/ui/AboveKeys';
import { Ask } from '../../../src/ui/Ask';
import { goBack } from '../../../src/ui/back';
import { Line } from '../../../src/ui/Line';
import { Loaded } from '../../../src/ui/Loaded';
import { Option } from '../../../src/ui/Option';
import { Pill, Press, TextButton } from '../../../src/ui/Press';
import { Footer, Header, OfflineBand, Problem } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Txt } from '../../../src/ui/Txt';
import { useForm } from '../../../src/ui/useForm';

const homeOf = (id?: string, invoice?: string): Href => (id ? `/suppliers/${id}` : invoice ? `/receive/${invoice}` : '/suppliers');

const LANGS = [['ko', '한글'], ['en', '영어']] as const;

/** What stops with it, before it is stopped. */
function Stop({ supplier: s, onStopped, onClose }: { supplier: SupplierDetail; onStopped: () => void; onClose: () => void }) {
  const toast = useToast();
  const online = useOnline();
  const { data } = useQuery({ queryKey: ['stop', s.id], queryFn: () => api.get<StopPreview>(`/api/suppliers/${s.id}/stop-preview`) });
  const resume = useAct(() => api.write('POST', `/api/suppliers/${s.id}/resume`), { done: () => toast.show(`${s.name} 다시 거래함`) });
  const stop = useAct(() => api.write('POST', `/api/suppliers/${s.id}/stop`), {
    done: () => {
      onStopped();
      toast.show(`${s.name} 거래 중지함`, () => resume.mutate(undefined));
    },
  });
  return (
    <Ask title={`${s.name}, 거래를 중지할까요?`} yes="거래 중지" busy={stop.isPending} disabled={!online || !data} onYes={() => stop.mutate(undefined)} onClose={onClose}>
      <Txt size={18} tint={color.soft} line={1.55}>발주할 때 이 회사가 안 나와요. 가격과 지난 거래는 그대로 남아요.</Txt>
      {!!data?.onlyHere && <Txt size={18} weight={700} line={1.55} style={{ marginTop: 10 }}>{`이 회사에서만 사는 상품: ${data.first}${data.onlyHere > 1 ? ` 외 ${data.onlyHere - 1}가지` : ''}`}</Txt>}
      {!!data?.coming && <Txt size={18} line={1.55} style={{ marginTop: 10 }}>{`오는 중인 ${data.coming}가지는 그대로 기다려요.`}</Txt>}
    </Ask>
  );
}

/** `invoice`: an invoice of a company that is not one of ours yet waits for this one, and `name` is on it. */
function SupplierForm({ supplier, invoice, name = '' }: { supplier?: SupplierDetail; invoice?: string; name?: string }) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const id = supplier?.id;
  const home = homeOf(id, invoice);
  const { before, form, ...typed } = useForm<Form>(`supplier ${id ?? invoice ?? ''}`, formOf(supplier ?? { ...EMPTY, name }), id ? '고친 내용 버림' : '거래처 추가 안 함', () =>
    router.push({ pathname: '/suppliers/edit', params: id ? { id } : invoice ? { invoice, name } : {} }),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const change = (part: Partial<Form>) => {
    typed.change(part);
    setProblem(null);
    save.reset();
  };

  const patch = (part: Partial<SupplierInput>) => api.write('PATCH', `/api/suppliers/${id}`, part);
  const undoEdit = useAct(patch, { done: () => toast.show('되돌림') });
  const undoAdd = useAct((added: string) => api.write('DELETE', `/api/suppliers/${added}`), { done: () => toast.show(`${form.name.trim()} 지움`) });
  // The answer can get lost after the company was added. Pressing again must not say that it is there already.
  const [idOf] = useState(() => sameId());
  const save = useAct(
    async (input: SupplierInput): Promise<{ undo?: () => void }> => {
      if (id) {
        const was = (read(before) as { input: SupplierInput }).input;
        const part = changes(was, input);
        if (!Object.keys(part).length) return {};
        await patch(part);
        return { undo: () => undoEdit.mutate(changes(input, was)) };
      }
      const added = await api.write<{ id: string }>('POST', '/api/suppliers', input, idOf(input));
      if (!invoice) return { undo: () => undoAdd.mutate(added.id) };
      await api.write('POST', `/api/invoices/${invoice}/problem`, { kind: 'supplier', value: added.id });
      return {};
    },
    {
      quiet: true,
      done: ({ undo }) => {
        typed.saved();
        if (undo || invoice) toast.show(id ? '저장함' : `${form.name.trim()} 추가함`, undo);
        goBack(router, home);
      },
    },
  );
  const press = () => {
    const now = read(form);
    if ('problem' in now) setProblem(now.problem);
    else save.mutate(now.input);
  };
  return (
    <>
      <Problem>{problem ?? save.error?.message}</Problem>
      <OfflineBand />
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1, borderTopWidth: 1, borderTopColor: color.line }}>
        <Line label="이름" labelWidth={96} value={form.name} onChangeText={(name) => change({ name })} maxLength={60} autoFocus={!id && !name} placeholder="invoice에 적힌 이름" />
        <Line label="이메일" labelWidth={96} value={form.email} onChangeText={(email) => change({ email })} inputMode="email" autoCapitalize="none" autoCorrect={false} maxLength={200} autoFocus={(!!id || !!name) && !form.email} placeholder="발주 이메일을 받는 곳" />
        <View role="radiogroup" aria-label="이메일 언어" style={styles.langs}>
          <Txt tint={color.muted} style={{ width: 96 }}>이메일 언어</Txt>
          {LANGS.map(([lang, name]) => (
            <Option key={lang} on={form.emailLang === lang} onPress={() => change({ emailLang: lang })}>{name}</Option>
          ))}
        </View>
        <Txt size={16} tint={color.soft} style={styles.optional}>아래는 안 적어도 돼요</Txt>
        <Line label="전화" labelWidth={96} value={form.phone} onChangeText={(phone) => change({ phone })} inputMode="tel" maxLength={40} />
        <Line label="최소 주문" labelWidth={96} value={form.minOrder} onChangeText={(minOrder) => change({ minOrder })} inputMode="decimal" maxLength={12} placeholder="예: 300" />
        <Line label="배송비" labelWidth={96} value={form.shipFee} onChangeText={(shipFee) => change({ shipFee })} inputMode="decimal" maxLength={12} placeholder="예: 25" />
        <Line label="메모" labelWidth={96} value={form.memo} onChangeText={(memo) => change({ memo })} maxLength={300} placeholder="예: 화요일에 배송" />
        {supplier && !supplier.stopped && <TextButton tint={color.warn} style={{ alignSelf: 'center', marginVertical: 20 }} onPress={() => setStopping(true)}>이 회사와 거래 중지</TextButton>}
      </ScrollView>
      <Footer>
        <Pill style={{ flex: 1 }} busy={save.isPending} disabled={!online} onPress={press}>저장</Pill>
      </Footer>
      {stopping && supplier && (
        <Stop
          supplier={supplier}
          onClose={() => setStopping(false)}
          onStopped={() => {
            setStopping(false);
            typed.saved();
            router.dismissTo('/suppliers');
          }}
        />
      )}
    </>
  );
}

export default function EditSupplier() {
  const router = useRouter();
  const { id, invoice, name } = useLocalSearchParams<{ id?: string; invoice?: string; name?: string }>();
  const supplier = useSupplier(id);
  return (
    <AboveKeys>
      <Header title={id ? '거래처 고치기' : '거래처 추가'} size={27} back={{ label: '뒤로', go: () => goBack(router, homeOf(id, invoice)) }} />
      {id ? <Loaded query={supplier}>{(s) => <SupplierForm supplier={s} />}</Loaded> : <SupplierForm invoice={invoice} name={name} />}
    </AboveKeys>
  );
}

const styles = StyleSheet.create({
  langs: { minHeight: 64, paddingLeft: 20, paddingRight: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  optional: { paddingVertical: 10, paddingHorizontal: 20, backgroundColor: color.air },
});
