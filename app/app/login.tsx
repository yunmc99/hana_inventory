import type { Art } from '@hana/core';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, type TextInputInstance, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProductArt } from '../src/art/ProductArt';
import { api, signIn } from '../src/api/session';
import { AboveKeys } from '../src/ui/AboveKeys';
import { Ask } from '../src/ui/Ask';
import { Line } from '../src/ui/Line';
import { Pill, TextButton } from '../src/ui/Press';
import { Problem } from '../src/ui/Screen';
import { Shade } from '../src/ui/Shade';
import { color } from '../src/ui/theme';
import { Title, Txt } from '../src/ui/Txt';
import { useToast } from '../src/ui/Toast';

const SHELVES: Art[][] = [
  ['ramen', 'ramen', 'udon', 'ramen', 'snack', 'snack', 'pie'],
  ['kimchi', 'kimchi', 'gochujang', 'soy', 'sesame', 'yakult', 'yakult'],
];

const Shelf = ({ arts, height }: { arts: Art[]; height: number }) => (
  <View aria-hidden>
    <View style={[styles.shelf, { height }]}>
      <Shade height={20} />
      {arts.map((art, i) => <ProductArt key={i} art={art} width={64} id={art === 'ramen' && i > 1 ? 'c' : undefined} style={styles.goods} />)}
    </View>
    <View style={styles.board} />
  </View>
);

export default function Login() {
  const { top, bottom } = useSafeAreaInsets();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [asking, setAsking] = useState(false);
  const [empty, setEmpty] = useState(false);
  const emailBox = useRef<TextInputInstance>(null);
  const passwordBox = useRef<TextInputInstance>(null);
  const known = /^\S+@\S+\.\S+$/.test(email.trim());

  const login = useMutation({
    mutationFn: () => api.write<{ token: string }>('POST', '/api/login', { email, password }),
    onSuccess: ({ token }) => signIn(token),
  });
  const forgot = useMutation({
    mutationFn: () => api.write('POST', '/api/password/forgot', { email }),
    onSuccess: () => toast.show('이메일로 링크를 보냈어요'),
    onError: (error) => toast.show(error.message),
    onSettled: () => setAsking(false),
  });
  const enter = () => {
    const missing = !email.trim() || !password;
    setEmpty(missing);
    if (!missing && !login.isPending) login.mutate();
  };

  return (
    // On an iPhone the list itself makes room, and also scrolls to the box that is typed in.
    <AboveKeys enabled={Platform.OS === 'android'}>
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false} automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingBottom: bottom + 24 }} style={{ backgroundColor: color.white }}>
        <Shelf arts={SHELVES[0]!} height={106 + top} />
        <Shelf arts={SHELVES[1]!} height={100} />
        <Title size={38} tight={5.5} line={1.15} style={{ paddingTop: 26, paddingHorizontal: 20, paddingBottom: 16 }}>하나마트 재고</Title>
        <View style={{ borderTopWidth: 1, borderTopColor: color.line }} />
        <Problem>{empty ? '이메일과 비밀번호를 적어 주세요.' : login.error?.message}</Problem>
        <Line
          ref={emailBox}
          label="이메일"
          value={email}
          onChangeText={setEmail}
          inputMode="email"
          autoCapitalize="none"
          autoComplete="username"
          autoCorrect={false}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordBox.current?.focus()}
        />
        <Line
          ref={passwordBox}
          label="비밀번호"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!shown}
          autoCapitalize="none"
          autoComplete="current-password"
          returnKeyType="go"
          onSubmitEditing={enter}
          right={<TextButton label={shown ? '비밀번호 숨기기' : '비밀번호 보기'} weight={700} underline={false} onPress={() => setShown(!shown)}>{shown ? '숨기기' : '보기'}</TextButton>}
        />
        <Pill onPress={enter} busy={login.isPending} height={62} size={21} style={{ marginTop: 18, marginHorizontal: 16 }}>로그인</Pill>
        <TextButton onPress={() => setAsking(true)} style={{ marginTop: 8, alignSelf: 'center' }}>비밀번호를 잊었어요</TextButton>
        <Txt size={16} tint={color.soft} center style={{ marginTop: 14, marginHorizontal: 24 }}>한 번 로그인하면 90일 동안 그대로 써요.</Txt>
        {asking && known && (
          <Ask title="비밀번호를 새로 만들까요?" yes="링크 보내기" busy={forgot.isPending} onYes={() => forgot.mutate()} onClose={() => setAsking(false)}>
            <Txt size={18} weight={700}>{email.trim()}</Txt>
            <Txt size={18} tint={color.soft}>이 주소로 링크를 보낼게요.</Txt>
          </Ask>
        )}
        {asking && !known && (
          <Ask title="비밀번호를 새로 만들까요?" yes="이메일 적기" no={null} onYes={() => (setAsking(false), setTimeout(() => emailBox.current?.focus(), 50))} onClose={() => setAsking(false)}>
            먼저 이메일 칸에 매장 이메일을 적어 주세요.
          </Ask>
        )}
      </ScrollView>
    </AboveKeys>
  );
}

const styles = StyleSheet.create({
  shelf: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', overflow: 'hidden', backgroundColor: color.air },
  goods: { marginHorizontal: -5, marginBottom: -2 },
  board: { height: 15, backgroundColor: color.white, borderBottomWidth: 3, borderBottomColor: color.edge },
});
