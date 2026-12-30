import type { ProductDetail } from '@hana/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useAct, useProduct, useUndo } from '../../../src/api/hooks';
import { api, queries, useOnline } from '../../../src/api/session';
import { type Ended, EraseSheet } from '../../../src/product/EraseSheet';
import { leave, type Way, wayOf } from '../../../src/product/open';
import { Parts } from '../../../src/product/Parts';
import { ProductForm } from '../../../src/product/ProductForm';
import { Ask } from '../../../src/ui/Ask';
import { goBack } from '../../../src/ui/back';
import { Loaded } from '../../../src/ui/Loaded';
import { TextButton } from '../../../src/ui/Press';
import { Header } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';

function End({ product: p, way, onStopped }: { product: ProductDetail; way: Way; onStopped: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const undo = useUndo();
  const [asking, setAsking] = useState<'stop' | 'erase' | null>(null);
  const close = () => setAsking(null);
  const stop = useAct(() => api.write('POST', `/api/products/${p.id}/stop`), {
    done: () => {
      close();
      toast.show(`${p.name} 판매 중지함`);
      onStopped();
    },
  });
  const ended = ({ erased, undo: id }: Ended) => {
    if (!erased) {
      toast.show(`${p.name} 판매 중지함`, () => undo(id!));
      return onStopped();
    }
    toast.show(`${p.name} 지움`);
    leave(router, way);
    queries.removeQueries({ queryKey: ['product', p.id] });
  };
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 20, paddingTop: 20 }}>
      {!p.stoppedAt && <TextButton onPress={() => setAsking('stop')}>판매 중지</TextButton>}
      <TextButton tint={color.warn} onPress={() => setAsking('erase')}>완전 삭제</TextButton>
      {asking === 'stop' && (
        <Ask title={`${p.name} 판매를 중지할까요?`} yes="판매 중지" busy={stop.isPending} disabled={!online} onYes={() => stop.mutate(undefined)} onClose={close}>
          재고 목록과 부족 알림에서 빠져요. 기록은 남고, 언제든 다시 팔 수 있어요.
        </Ask>
      )}
      {asking === 'erase' && <EraseSheet products={[p]} onDone={ended} onClose={close} />}
    </View>
  );
}

export default function Edit() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string; from?: string; into?: string; sub?: string }>();
  const way = wayOf(params);
  const product = useProduct(params.id);
  const back = { label: '뒤로', go: () => goBack(router, { pathname: '/product/[id]', params: { id: params.id, ...way } }) };
  return (
    <>
      {!product.data && <Header title="상품 고치기" back={back} />}
      <Loaded query={product}>
        {(p) => (
          <ProductForm
            key={p.id}
            title="상품 고치기"
            back={back}
            initial={p}
            onSaved={back.go}
            below={
              <>
                <Parts product={p} way={way} />
                <End product={p} way={way} onStopped={back.go} />
              </>
            }
          />
        )}
      </Loaded>
    </>
  );
}
