import { type ProductRow, ro } from '@hana/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useAct } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { isElsewhere, openFresh, type Way } from '../product/open';
import { Ask } from '../ui/Ask';
import { useToast } from '../ui/Toast';
import { Known } from './Known';

/** A barcode nobody knew yet, or something that is moved off the product it was on. */
export type What = { code: string; moving?: boolean } | { item: string };

type Props = { product: ProductRow; what: What; way: Way; onClose: () => void };

/** Nothing is ever joined without a person saying yes. */
export function BindAsk({ product, what, way, onClose }: Props) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const [joined, setJoined] = useState(false);
  const fresh = 'code' in what && !what.moving;
  const leave = () => {
    onClose();
    openFresh(router, product.id, way);
  };
  const bind = useAct(
    () => {
      if ('item' in what) return api.write('POST', `/api/supplier-items/${what.item}/move`, { productId: product.id });
      if (what.moving) return api.write('POST', `/api/barcodes/${encodeURIComponent(what.code)}/move`, { productId: product.id });
      return api.write('POST', `/api/products/${product.id}/barcodes`, { raw: what.code });
    },
    {
      done: () => {
        toast.show(fresh ? `${product.name}에 묶음` : `${ro(product.name)} 옮김`);
        if (fresh && isElsewhere(way, product)) setJoined(true);
        else leave();
      },
    },
  );
  if (joined && 'into' in way) return <Known product={product} way={way} onClose={leave} />;
  const text = fresh
    ? `앞으로 이 바코드를 찍어도 ${ro(product.name)} 나오고, 재고도 하나로 합쳐요.`
    : 'item' in what
      ? `산 기록과 가격도 ${ro(product.name)} 같이 가요.`
      : `앞으로 이 바코드를 찍으면 ${ro(product.name)} 나와요. 재고 개수는 그대로예요.`;
  return (
    <Ask title={fresh ? `${product.name}에 묶을까요?` : `${ro(product.name)} 옮길까요?`} yes={fresh ? '묶기' : '옮기기'} busy={bind.isPending} disabled={!online} onYes={() => bind.mutate(undefined)} onClose={onClose}>
      {text}
    </Ask>
  );
}
