import type { ProductDetail } from '@hana/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAct } from '../api/hooks';
import { api, useOnline } from '../api/session';
import type { What } from '../scan/BindAsk';
import { Pill, TextButton } from '../ui/Press';
import { OfflineBand } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { color } from '../ui/theme';
import { useToast } from '../ui/Toast';
import { Title, Txt } from '../ui/Txt';
import type { From } from './open';

type Part = { key: string; name: string; detail: string; what: What; url: string };

/** The barcodes and supplier items that are joined in this product. Each can be taken off again. */
export function Parts({ product: p, from }: { product: ProductDetail; from: From }) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const [picked, setPicked] = useState<Part | null>(null);
  const split = useAct((part: Part) => api.write<{ productId: string }>('POST', part.url, { productId: null }), {
    done: () => {
      setPicked(null);
      toast.show('새 상품으로 뗐어요. 개수를 세어 주세요');
    },
  });
  const groups: [string, Part[]][] = [
    ['바코드', p.barcodes.map((raw) => ({ key: raw, name: raw, detail: '', what: { code: raw, moving: true }, url: `/api/barcodes/${encodeURIComponent(raw)}/move` }))],
    ['거래처 상품', p.items.map((i) => ({ key: i.id, name: `${i.supplier} ${i.name}`, detail: [i.size, i.code && `코드 ${i.code}`].filter(Boolean).join(', '), what: { item: i.id }, url: `/api/supplier-items/${i.id}/move` }))],
  ];
  const move = ({ what }: Part) => {
    setPicked(null);
    router.push({ pathname: '/scan/bind', params: { ...('item' in what ? { item: what.item } : { code: what.code, moving: '1' }), from } });
  };
  return (
    <>
      {groups.map(([title, parts]) => parts.length > 0 && (
        <View key={title}>
          <Title size={18} style={styles.head}>{title}</Title>
          {parts.map((part) => (
            <View key={part.key} style={styles.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt size={18} weight={600}>{part.name}</Txt>
                {!!part.detail && <Txt size={16} tint={color.muted}>{part.detail}</Txt>}
              </View>
              <TextButton label={`${part.name} 떼기`} onPress={() => setPicked(part)}>떼기</TextButton>
            </View>
          ))}
        </View>
      ))}
      {picked && (
        <Sheet label="떼기" onClose={() => setPicked(null)}>
          <Title size={25}>이 상품에서 뗄까요?</Title>
          <Txt size={18} tint={color.soft} line={1.55} style={{ marginTop: 8, marginBottom: 18 }}>{picked.name}</Txt>
          <View style={{ gap: 10 }}>
            <OfflineBand />
            <Pill height={60} disabled={!online} onPress={() => move(picked)}>다른 상품으로 옮기기</Pill>
            <Pill tone="light" height={60} busy={split.isPending} disabled={!online} onPress={() => split.mutate(picked)}>새 상품으로 떼기</Pill>
          </View>
        </Sheet>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  head: { paddingVertical: 10, paddingHorizontal: 20, backgroundColor: color.air },
  row: { minHeight: 60, paddingVertical: 6, paddingLeft: 20, paddingRight: 8, borderBottomWidth: 1, borderBottomColor: color.line, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
