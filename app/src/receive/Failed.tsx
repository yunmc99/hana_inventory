import type { InvoiceView } from '@hana/core';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useAct } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { Pill, TextButton } from '../ui/Press';
import { Footer } from '../ui/Screen';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';
import { Page } from './drawings';

export function Failed({ invoice: v, onDelete }: { invoice: InvoiceView; onDelete: () => void }) {
  const router = useRouter();
  const online = useOnline();
  const read = useAct(() => api.write('POST', `/api/invoices/${v.id}/read`));
  // The page that stopped it. When all were read and nothing was on them, it can only be the first.
  const page = (v.pages.find((p) => !p.fileId) ?? v.pages[0])?.n ?? 1;
  return (
    <>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, paddingBottom: 20 }}>
        <View style={{ opacity: 0.55 }}><Page width={150} /></View>
        <Title size={27} center style={{ marginTop: 26 }}>invoice를 못 읽었어요</Title>
        <Txt size={18} tint={color.soft} center line={1.55} style={{ marginTop: 6 }}>{v.error}</Txt>
        <TextButton onPress={onDelete} style={{ marginTop: 14 }}>invoice 지우기</TextButton>
      </View>
      <Footer>
        <Pill tone="light" style={{ width: 128 }} busy={read.isPending} disabled={!online} onPress={() => read.mutate(undefined)}>다시 읽기</Pill>
        <Pill style={{ flex: 1 }} disabled={!online} onPress={() => router.push({ pathname: '/receive/camera', params: { invoice: v.id, page: String(page) } })}>{v.pages.length > 1 ? `${page}번째 장 다시 찍기` : '다시 찍기'}</Pill>
      </Footer>
    </>
  );
}
