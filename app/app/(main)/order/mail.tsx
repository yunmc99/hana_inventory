import { orderMail, type OrderPreview, type OrderResult, qtyText } from '@hana/core';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import type { ApiError } from '../../../src/api/client';
import { useAct, useCart, usePreview } from '../../../src/api/hooks';
import { api, useOnline } from '../../../src/api/session';
import { answered, dropLetter, keepLetter, letterTo } from '../../../src/order/letters';
import { AboveKeys } from '../../../src/ui/AboveKeys';
import { goBack } from '../../../src/ui/back';
import { Loaded } from '../../../src/ui/Loaded';
import { Pill } from '../../../src/ui/Press';
import { Footer, Header, OfflineBand, Problem } from '../../../src/ui/Screen';
import { color, face } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Txt } from '../../../src/ui/Txt';

const Words = ({ label, value, onChange }: { label: string; value: string; onChange: (text: string) => void }) => (
  <View style={{ paddingHorizontal: 20, paddingVertical: 14 }}>
    <Txt size={16} tint={color.muted}>{label}</Txt>
    <TextInput
      accessibilityLabel={label}
      value={value}
      onChangeText={onChange}
      multiline
      maxLength={1000}
      placeholder="안 적어도 돼요"
      placeholderTextColor={color.off}
      style={[styles.words, Platform.OS === 'web' && ({ fieldSizing: 'content' } as object)]}
    />
  </View>
);

const Fact = ({ label, children, button }: { label: string; children: string; button?: ReactNode }) => (
  <View style={styles.fact}>
    <Txt tint={color.muted} style={{ width: 76 }}>{label}</Txt>
    <Txt size={18} weight={600} style={{ flex: 1 }}>{children}</Txt>
    {button}
  </View>
);

function Letter({ id, preview }: { id: string; preview: OrderPreview }) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const failed = useCart().data?.orders.find((o) => o.supplierId === id && o.state === 'failed');
  const [letter, setLetter] = useState(() => letterTo(id));
  const { supplier, to, lines } = preview;
  const greeting = letter.greeting ?? preview.greeting;
  const closing = letter.closing ?? preview.closing;
  const mail = orderMail({ ...preview, greeting, closing });
  function write(change: { greeting?: string; closing?: string }) {
    const next = { ...letterTo(id), ...change };
    keepLetter(id, next);
    setLetter(next);
  }

  const send = useAct(
    (via: 'email' | 'copy') => {
      const { requestId } = letterTo(id);
      keepLetter(id, { ...letterTo(id), requestId });
      return api.write<OrderResult>('POST', '/api/orders', { via, supplierId: id, greeting, closing, lines: lines.map(({ supplierItemId, qty, unit }) => ({ supplierItemId, qty, unit })) }, requestId);
    },
    {
      quiet: true,
      done: ({ orderId, state }, via) => {
        answered(id);
        if (state === 'failed') return;
        if (state !== 'sent') return router.dismissTo('/order/cart');
        dropLetter(id);
        // Taking back a quantity now would order the same goods again.
        toast.drop();
        router.replace({ pathname: '/order/sent', params: { order: orderId, supplierId: id, supplier, count: lines.length, via } });
      },
      failed: (error) => {
        if ((error as ApiError).status) answered(id);
      },
    },
  );
  const problem = send.error?.message ?? (failed && `안 보냈어요. ${failed.message}`);
  const off = !online || send.isPending;
  async function copy() {
    await Clipboard.setStringAsync(mail.text);
    toast.show('내용 복사함');
  }
  return (
    <AboveKeys>
      <OfflineBand />
      <Problem>{send.isPending ? null : problem}</Problem>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" style={{ flex: 1 }}>
        {to ? <Fact label="받는 곳">{to}</Fact> : (
          <Fact label="받는 곳" button={<Pill tone="light" height={44} size={17} style={{ paddingHorizontal: 16 }} onPress={() => router.push({ pathname: '/suppliers/edit', params: { id } })}>이메일 넣기</Pill>}>이메일 없음</Fact>
        )}
        {to ? <Fact label="제목">{mail.subject}</Fact> : null}
        <Words label="인사말" value={greeting} onChange={(text) => write({ greeting: text })} />
        <View style={styles.table}>
          {lines.map((l, i) => (
            <View key={l.supplierItemId} style={styles.line}>
              <Txt weight={700} tint={color.soft} style={{ width: 28 }}>{String(i + 1)}</Txt>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt size={18} weight={700} line={1.35}>{l.name}</Txt>
                <Txt size={16} tint={color.soft}>{[l.code ? `상품코드 ${l.code}` : '상품코드 없음', l.size].filter(Boolean).join(', ')}</Txt>
              </View>
              <Txt size={18} weight={700} style={{ flexShrink: 0 }}>{qtyText(l.qty, l.unit)}</Txt>
            </View>
          ))}
        </View>
        <Words label="끝인사" value={closing} onChange={(text) => write({ closing: text })} />
        {!!to && failed && (
          <View style={{ paddingHorizontal: 20, paddingBottom: 24, gap: 12 }}>
            <Txt tint={color.soft} line={1.5}>이메일이 계속 안 되면 내용을 복사해서 문자나 카카오톡으로 보낸 다음 눌러 주세요.</Txt>
            <Pill tone="light" height={54} size={18} disabled={off} onPress={() => send.mutate('copy')}>다른 방법으로 보냈어요</Pill>
          </View>
        )}
        {!to && <Txt tint={color.soft} line={1.5} style={{ paddingHorizontal: 20, paddingBottom: 20 }}>복사해서 문자나 카카오톡으로 보낸 다음 “발주했어요”를 눌러 주세요.</Txt>}
      </ScrollView>
      <Footer>
        <Pill tone="light" style={{ width: 128 }} onPress={() => void copy()}>내용 복사</Pill>
        <Pill style={{ flex: 1 }} busy={send.isPending} disabled={off} onPress={() => send.mutate(to ? 'email' : 'copy')}>{!to ? '발주했어요' : failed ? '다시 보내기' : '이메일 보내기'}</Pill>
      </Footer>
    </AboveKeys>
  );
}

export default function Mail() {
  const router = useRouter();
  const { supplier: id } = useLocalSearchParams<{ supplier: string }>();
  const preview = usePreview(id);
  const { data } = preview;
  return (
    <>
      <Header title={data ? `${data.supplier} ${data.to ? '이메일' : '발주서'}` : '발주서'} size={27} back={{ label: '뒤로', go: () => goBack(router, '/order/cart') }} />
      <Loaded query={preview}>{(p) => <Letter key={id} id={id} preview={p} />}</Loaded>
    </>
  );
}

const styles = StyleSheet.create({
  fact: { minHeight: 56, paddingVertical: 10, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: color.line, flexDirection: 'row', alignItems: 'center' },
  words: { minHeight: 84, paddingTop: 8, paddingBottom: 8, paddingHorizontal: 0, borderBottomWidth: 2, borderBottomColor: color.line, color: color.ink, textAlignVertical: 'top', fontFamily: face(500), fontSize: 18, lineHeight: 28 },
  table: { backgroundColor: color.air, paddingVertical: 6 },
  line: { minHeight: 64, paddingVertical: 8, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
