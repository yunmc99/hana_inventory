import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, type TextInputInstance } from 'react-native';
import { useAct } from '../../../src/api/hooks';
import { api, useOnline } from '../../../src/api/session';
import { AboveKeys } from '../../../src/ui/AboveKeys';
import { goBack } from '../../../src/ui/back';
import { Line } from '../../../src/ui/Line';
import { Pill } from '../../../src/ui/Press';
import { Footer, Header, OfflineBand, Problem } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Txt } from '../../../src/ui/Txt';

const wrong = ({ now, next, again }: { now: string; next: string; again: string }) =>
  !now ? '지금 비밀번호를 적어 주세요.' : next.length < 8 ? '새 비밀번호는 8자 이상이어야 해요.' : next !== again ? '새 비밀번호 두 개가 서로 달라요.' : null;

export default function Password() {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const [form, setForm] = useState({ now: '', next: '', again: '' });
  const [problem, setProblem] = useState<string | null>(null);
  const next = useRef<TextInputInstance>(null);
  const again = useRef<TextInputInstance>(null);
  const back = () => goBack(router, '/settings');
  const save = useAct(() => api.write('POST', '/api/password', { now: form.now, next: form.next }), {
    quiet: true,
    done: () => {
      toast.show('비밀번호 바꿈');
      back();
    },
  });
  const change = (part: Partial<typeof form>) => {
    setForm({ ...form, ...part });
    setProblem(null);
    save.reset();
  };
  const press = () => {
    const bad = wrong(form);
    setProblem(bad);
    if (!bad && online && !save.isPending) save.mutate(undefined);
  };
  const line = { labelWidth: 124, secureTextEntry: true, autoCapitalize: 'none', submitBehavior: 'submit', maxLength: 200 } as const;
  return (
    <AboveKeys>
      <Header title="비밀번호 바꾸기" back={{ label: '설정으로', go: back }} />
      <Problem>{problem ?? save.error?.message}</Problem>
      <OfflineBand />
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1, borderTopWidth: 1, borderTopColor: color.line }}>
        <Line {...line} label="지금 비밀번호" value={form.now} onChangeText={(now) => change({ now })} autoComplete="current-password" returnKeyType="next" onSubmitEditing={() => next.current?.focus()} />
        <Line {...line} ref={next} label="새 비밀번호" value={form.next} onChangeText={(text) => change({ next: text })} placeholder="8자 이상" autoComplete="new-password" returnKeyType="next" onSubmitEditing={() => again.current?.focus()} />
        <Line {...line} ref={again} label="한 번 더" name="새 비밀번호 한 번 더" value={form.again} onChangeText={(text) => change({ again: text })} autoComplete="new-password" returnKeyType="go" onSubmitEditing={press} />
        <Txt line={1.6} tint={color.soft} style={{ paddingVertical: 16, paddingHorizontal: 20 }}>바꾸면 다른 휴대폰은 모두 로그아웃돼요.{'\n'}휴대폰을 잃어버렸을 때도 여기서 바꾸세요.</Txt>
      </ScrollView>
      <Footer>
        <Pill style={{ flex: 1 }} busy={save.isPending} disabled={!online} onPress={press}>바꾸기</Pill>
      </Footer>
    </AboveKeys>
  );
}
