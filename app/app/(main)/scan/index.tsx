import type { ProductDetail } from '@hana/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useCategories } from '../../../src/api/hooks';
import { homeOf, shelfOf, wayOf } from '../../../src/product/open';
import { Known } from '../../../src/scan/Known';
import { Scanner } from '../../../src/scan/Scanner';
import { goBack } from '../../../src/ui/back';
import { useToast } from '../../../src/ui/Toast';

/** The camera. When it was opened from a shelf, what is scanned goes onto that shelf. */
export default function Scan() {
  const router = useRouter();
  const toast = useToast();
  const way = wayOf({ ...useLocalSearchParams<{ into?: string; sub?: string }>(), from: 'scan' });
  const to = 'into' in way ? { categoryId: way.into, sub: way.sub } : null;
  const category = useCategories().data?.find((c) => c.id === to?.categoryId);
  const [known, setKnown] = useState<ProductDetail | null>(null);
  const found = (p: ProductDetail) => {
    const here = !to || (p.categoryId === to.categoryId && (!to.sub || p.sub === to.sub));
    if (here || p.stoppedAt) router.push({ pathname: '/product/[id]', params: { id: p.id, ...way } });
    else setKnown(p);
  };
  const moved = () => {
    toast.show(`${known!.name} 옮김`, () => router.push(homeOf(way)), '하나 더');
    router.dismissTo(shelfOf(way));
  };
  return (
    <>
      <Scanner
        way={way}
        onProduct={found}
        paused={!!known}
        adding={to ? to.sub || category?.name : undefined}
        close={to ? { label: '그만 추가하기', icon: 'close', go: () => goBack(router, shelfOf(way)) } : undefined}
      />
      {known && to && <Known product={known} to={to} onMoved={moved} onClose={() => setKnown(null)} />}
    </>
  );
}
