import type { ProductDetail } from '@hana/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useAct, useProduct } from '../../../src/api/hooks';
import { api, queries, useOnline } from '../../../src/api/session';
import { type From, fromOf, leave } from '../../../src/product/open';
import { Parts } from '../../../src/product/Parts';
import { ProductForm } from '../../../src/product/ProductForm';
import { Ask } from '../../../src/ui/Ask';
import { goBack } from '../../../src/ui/back';
import { Loaded } from '../../../src/ui/Loaded';
import { TextButton } from '../../../src/ui/Press';
import { Header } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';

function End({ product: p, from, onStopped }: { product: ProductDetail; from: From; onStopped: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const [asking, setAsking] = useState<'stop' | 'erase' | null>(null);
  const close = () => setAsking(null);
  const stop = useAct(() => api.write('POST', `/api/products/${p.id}/stop`), {
    done: () => {
      close();
      toast.show(`${p.name} 판매 중지함`);
      onStopped();
    },
  });
  const erase = useAct(() => api.write('DELETE', `/api/products/${p.id}`), {
    done: () => {
      close();
      toast.show(`${p.name} 지움`);
      leave(router, from);
      queries.removeQueries({ queryKey: ['product', p.id] });
    },
  });
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 20, paddingTop: 20 }}>
      {!p.stoppedAt && <TextButton onPress={() => setAsking('stop')}>판매 중지</TextButton>}
      <TextButton tint={color.warn} onPress={() => setAsking('erase')}>완전 삭제</TextButton>
      {asking === 'stop' && (
        <Ask title={`${p.name} 판매를 중지할까요?`} yes="판매 중지" busy={stop.isPending} disabled={!online} onYes={() => stop.mutate(undefined)} onClose={close}>
          재고 목록과 부족 알림에서 빠져요. 기록은 남고, 언제든 다시 팔 수 있어요.
        </Ask>
      )}
      {asking === 'erase' && (
        <Ask tone="warn" title={`${p.name} 완전히 지울까요?`} yes="완전 삭제" busy={erase.isPending} disabled={!online} onYes={() => erase.mutate(undefined, { onError: close })} onClose={close}>
          되돌릴 수 없어요. 잘못 등록한 상품만 지우고, 이제 안 파는 상품은 판매 중지를 쓰세요.
        </Ask>
      )}
    </View>
  );
}

export default function Edit() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string; from?: string }>();
  const from = fromOf(params.from);
  const product = useProduct(params.id);
  const back = { label: '뒤로', go: () => goBack(router, { pathname: '/product/[id]', params: { id: params.id, from } }) };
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
                <Parts product={p} from={from} />
                <End product={p} from={from} onStopped={back.go} />
              </>
            }
          />
        )}
      </Loaded>
    </>
  );
}
