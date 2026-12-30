import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSimilar } from '../../../src/api/hooks';
import { fromOf, HOME, leave, openFresh } from '../../../src/product/open';
import { ProductForm } from '../../../src/product/ProductForm';
import { goBack } from '../../../src/ui/back';
import { Press } from '../../../src/ui/Press';
import { color } from '../../../src/ui/theme';
import { Txt } from '../../../src/ui/Txt';

/** Warns while the name is typed, before the same product gets a second stock count. */
function Alike({ name, size, onPress }: { name: string; size: string; onPress: () => void }) {
  const [asked, setAsked] = useState({ name: '', size: '' });
  useEffect(() => {
    const timer = setTimeout(() => setAsked({ name: name.trim(), size: size.trim() }), 300);
    return () => clearTimeout(timer);
  }, [name, size]);
  const similar = useSimilar(asked.name, asked.size).data;
  if (!name.trim() || !asked.name || !similar?.length) return null;
  return (
    <Press accessibilityLabel="비슷한 상품이 있어요" onPress={onPress} style={{ paddingVertical: 12, paddingHorizontal: 20, backgroundColor: color.yellow }}>
      <Txt weight={700}>비슷한 상품이 있어요</Txt>
      <Txt numberOfLines={1}>{similar.slice(0, 2).map((p) => p.name).join(', ')}</Txt>
      <Txt weight={700} style={{ marginTop: 2, textDecorationLine: 'underline' }}>같은 상품이면 묶기</Txt>
    </Press>
  );
}

export default function New() {
  const router = useRouter();
  const { code, ...params } = useLocalSearchParams<{ code?: string; from?: string }>();
  const from = params.from ? fromOf(params.from) : 'scan';
  return (
    <ProductForm
      title="새 상품"
      back={{ label: '뒤로', go: () => goBack(router, HOME[from]) }}
      barcode={code}
      // While counting, the next product matters more than a look at this one.
      onSaved={(id) => (from === 'count' ? leave(router, from) : openFresh(router, id, from))}
      above={({ name, size }) => (
        <View>
          <Txt tint={color.soft} style={{ paddingTop: 14, paddingBottom: 4, paddingHorizontal: 20 }}>{code ? `바코드 ${code}` : '바코드 없는 상품'}</Txt>
          {!!code && <Alike name={name} size={size} onPress={() => router.push({ pathname: '/scan/bind', params: { code, name: name.trim(), size: size.trim(), from } })} />}
        </View>
      )}
    />
  );
}
