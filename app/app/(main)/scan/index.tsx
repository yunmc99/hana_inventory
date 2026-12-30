import type { ProductDetail } from '@hana/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useCategories } from '../../../src/api/hooks';
import { isElsewhere, shelfOf, wayOf } from '../../../src/product/open';
import { Known } from '../../../src/scan/Known';
import { Scanner } from '../../../src/scan/Scanner';
import { goBack } from '../../../src/ui/back';

/** The camera. When it was opened from a shelf, what is scanned goes onto that shelf. */
export default function Scan() {
  const router = useRouter();
  const way = wayOf({ ...useLocalSearchParams<{ into?: string; sub?: string }>(), from: 'scan' });
  const to = 'into' in way ? way : null;
  const category = useCategories().data?.find((c) => c.id === to?.into);
  const [known, setKnown] = useState<ProductDetail | null>(null);
  const found = (p: ProductDetail) => (isElsewhere(way, p) ? setKnown(p) : router.push({ pathname: '/product/[id]', params: { id: p.id, ...way } }));
  return (
    <>
      <Scanner
        way={way}
        onProduct={found}
        paused={!!known}
        adding={to ? to.sub || category?.name : undefined}
        close={to ? { label: '그만 추가하기', icon: 'close', go: () => goBack(router, shelfOf(way)) } : undefined}
      />
      {known && to && <Known product={known} way={to} onClose={() => setKnown(null)} />}
    </>
  );
}
