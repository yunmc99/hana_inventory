import type { ProductRow } from '@hana/core';
import { type ReactElement, useEffect, useState } from 'react';
import { useSearch } from '../api/hooks';
import { Empty, Loaded } from '../ui/Loaded';
import { PRODUCT_AIR, PRODUCT_LABEL, ProductCell, Shelves } from './Shelf';

const MOST = 50;

/** Waits for a short pause in the typing before it asks the server. */
export function useFound(text: string) {
  const [q, setQ] = useState('');
  const wanted = text.trim();
  useEffect(() => {
    const timer = setTimeout(() => setQ(wanted), wanted ? 200 : 0);
    return () => clearTimeout(timer);
  }, [wanted]);
  const query = useSearch(q);
  const n = query.data?.length ?? 0;
  return { query, title: !query.data ? '찾는 중' : n < MOST ? `${n}가지 찾음` : `${MOST}가지 넘게 찾음` };
}

type Props = { found: ReturnType<typeof useFound>; onPick: (product: ProductRow) => void; /** While several are being chosen: whether this one is. */ picked?: (id: string) => boolean; top?: ReactElement };

export const SearchList = ({ found, onPick, picked, top }: Props) => (
  <Loaded query={found.query}>
    {(rows) => (
      <Shelves
        data={rows}
        id={(p) => p.id}
        air={PRODUCT_AIR}
        label={PRODUCT_LABEL}
        top={top}
        cell={(p) => <ProductCell product={p} picked={picked?.(p.id)} onPress={onPick} />}
        empty={<Empty title="찾는 상품이 없어요.">바코드를 스캔해서 등록할 수 있어요.</Empty>}
      />
    )}
  </Loaded>
);
