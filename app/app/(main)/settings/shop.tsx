import type { StoreSettings } from '@hana/core';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance, StyleSheet, TextInput, View } from 'react-native';
import { useAct, useSettings } from '../../../src/api/hooks';
import { api, useOnline } from '../../../src/api/session';
import { AboveKeys } from '../../../src/ui/AboveKeys';
import { goBack } from '../../../src/ui/back';
import { Line } from '../../../src/ui/Line';
import { Loaded } from '../../../src/ui/Loaded';
import { Pill } from '../../../src/ui/Press';
import { Footer, Header, OfflineBand, Problem } from '../../../src/ui/Screen';
import { color, face } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Txt } from '../../../src/ui/Txt';

const put = (store: StoreSettings & { password?: string }) => api.write('PUT', '/api/settings', store);

/** What was typed when the person left without saving and then took that back. */
let kept: StoreSettings | null = null;

function Letter({ label, value, onChange, onWrite }: { label: string; value: string; onChange: (text: string) => void; onWrite: (y: number | null) => void }) {
  const y = useRef(0);
  return (
    <View onLayout={(e) => void (y.current = e.nativeEvent.layout.y)} style={styles.letter}>
      <Txt tint={color.muted} style={{ marginBottom: 6 }}>{label}</Txt>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} onFocus={() => onWrite(y.current)} onBlur={() => onWrite(null)} multiline numberOfLines={3} maxLength={1000} maxFontSizeMultiplier={1.3} textAlignVertical="top" style={styles.text} />
    </View>
  );
}

function Form({ saved }: { saved: StoreSettings }) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const [before] = useState(saved);
  const [form, setForm] = useState(() => kept ?? saved);
  // The login email decides who gets a new password, so changing it asks for the one of now.
  const [password, setPassword] = useState('');
  const moved = form.email.trim().toLowerCase() !== before.email;
  const undo = useAct(put, { done: () => toast.show('되돌림') });
  const save = useAct(put, {
    quiet: true,
    done: () => {
      unsaved.current = null;
      toast.show('저장함', () => undo.mutate({ ...before, password }));
      goBack(router, '/settings');
    },
  });

  // However the person leaves, by a button or by a swipe, typed words are not lost without a word.
  const unsaved = useRef<StoreSettings | null>(null);
  useEffect(() => {
    kept = null;
    return () => {
      const lost = unsaved.current;
      if (lost)
        toast.show('고친 내용 버림', () => {
          kept = lost;
          router.push('/settings/shop');
        });
    };
  }, []);

  // Several lines of text do not scroll above the keyboard by themselves.
  const page = useRef<ScrollViewInstance>(null);
  const writing = useRef<number | null>(null);
  const show = () => writing.current !== null && page.current?.scrollTo({ y: writing.current });
  const onWrite = (y: number | null) => {
    writing.current = y;
    show();
  };

  const change = (part: Partial<StoreSettings>) => {
    const next = { ...form, ...part };
    setForm(next);
    save.reset();
  };
  useEffect(() => {
    unsaved.current = JSON.stringify(form) === JSON.stringify(before) ? null : form;
  }, [form, before]);
  return (
    <>
      <Problem>{save.error?.message}</Problem>
      <OfflineBand />
      <ScrollView ref={page} onLayout={show} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1, borderTopWidth: 1, borderTopColor: color.line }}>
        <Line label="매장 이름" labelWidth={96} value={form.name} onChangeText={(name) => change({ name })} maxLength={60} />
        <Line label="매장 이메일" labelWidth={96} value={form.email} onChangeText={(email) => change({ email })} inputMode="email" autoCapitalize="none" autoCorrect={false} maxLength={200} />
        {moved && <Line label="지금 비밀번호" labelWidth={124} value={password} onChangeText={(text) => (setPassword(text), save.reset())} secureTextEntry autoCapitalize="none" autoComplete="current-password" maxLength={200} />}
        <Txt size={16} line={1.55} tint={color.soft} style={styles.why}>{moved ? '로그인 이메일도 바뀌어서 지금 비밀번호가 필요해요.' : '거래처 답장이 이 주소로 와요. 로그인할 때도 써요.'}</Txt>
        <Letter label="발주 이메일 첫인사" value={form.greeting} onChange={(greeting) => change({ greeting })} onWrite={onWrite} />
        <Letter label="발주 이메일 끝인사" value={form.closing} onChange={(closing) => change({ closing })} onWrite={onWrite} />
      </ScrollView>
      <Footer>
        <Pill style={{ flex: 1 }} busy={save.isPending} disabled={!online} onPress={() => save.mutate({ ...form, password })}>저장</Pill>
      </Footer>
    </>
  );
}

export default function Shop() {
  const router = useRouter();
  const settings = useSettings();
  return (
    <AboveKeys>
      <Header title="매장과 발주 이메일" size={27} back={{ label: '설정으로', go: () => goBack(router, '/settings') }} />
      <Loaded query={settings}>{(saved) => <Form saved={saved} />}</Loaded>
    </AboveKeys>
  );
}

const styles = StyleSheet.create({
  why: { paddingTop: 12, paddingHorizontal: 20, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: color.line, backgroundColor: color.air },
  letter: { paddingTop: 16, paddingHorizontal: 20, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: color.line },
  text: { minHeight: 92, padding: 0, color: color.ink, fontFamily: face(500), fontSize: 19, lineHeight: 30, letterSpacing: -0.4 },
});
