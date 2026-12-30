import { countText } from '@hana/core';
import { type Href, useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useCategories, useProducts, useSettings, useSetup } from '../../../src/api/hooks';
import { api, signOut } from '../../../src/api/session';
import { Ask } from '../../../src/ui/Ask';
import { GoLine } from '../../../src/ui/GoLine';
import { Header, OfflineBand } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { Title } from '../../../src/ui/Txt';

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <View role="region" aria-label={title} style={{ marginBottom: 8, backgroundColor: color.white }}>
    <Title size={17} weight={700} tint={color.soft} style={{ paddingTop: 15, paddingHorizontal: 20, paddingBottom: 9 }}>{title}</Title>
    {children}
  </View>
);

function SignOut({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const leave = async () => {
    setBusy(true);
    // Without a connection this phone still forgets its login.
    await api.write('POST', '/api/logout').catch(() => {});
    signOut();
  };
  return <Ask title="로그아웃할까요?" yes="로그아웃" busy={busy} onYes={leave} onClose={onClose}>이 휴대폰에서만 나가요. 재고와 발주는 그대로 있어요.</Ask>;
}

export default function Settings() {
  const router = useRouter();
  const go = (href: Href) => () => router.push(href);
  const [leaving, setLeaving] = useState(false);
  const store = useSettings().data;
  const categories = useCategories().data?.filter((c) => c.id !== 'none');
  const stopped = useProducts({ status: 'stopped' }).data;
  const setup = useSetup().data;
  const left = (n: number, unit: string) => (n ? `${countText(n)}${unit} 남음` : '다 했어요');
  return (
    <>
      <Header title="설정" />
      <OfflineBand />
      <ScrollView style={{ backgroundColor: color.air }} contentContainerStyle={{ paddingBottom: 90 }}>
        <Section title="매장">
          <GoLine name="매장과 발주 이메일" value={store?.name} onPress={go('/settings/shop')} />
          <GoLine name="카테고리 정리" value={categories && `${categories.length}개`} onPress={go('/settings/categories')} />
          <GoLine name="판매 중지한 상품" value={stopped && (stopped.length ? `${countText(stopped.length)}가지` : '없음')} onPress={go('/settings/stopped')} />
        </Section>
        <Section title="처음 준비">
          <GoLine name="같은 상품 묶기" value={setup && left(setup.groups, '개')} onPress={go('/settings/group')} />
          <GoLine name="첫 재고 확인" value={setup && left(setup.total - setup.done, '가지')} onPress={go('/settings/count')} />
        </Section>
        <Section title="계정">
          <GoLine name="비밀번호 바꾸기" onPress={go('/settings/password')} />
          <GoLine name="로그아웃" onPress={() => setLeaving(true)} />
        </Section>
      </ScrollView>
      {leaving && <SignOut onClose={() => setLeaving(false)} />}
    </>
  );
}
