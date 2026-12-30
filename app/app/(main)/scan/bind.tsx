import type { ProductRow } from '@hana/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useSimilar } from '../../../src/api/hooks';
import { wayOf } from '../../../src/product/open';
import { BindAsk, type What } from '../../../src/scan/BindAsk';
import { SearchBar } from '../../../src/stock/SearchBar';
import { SearchList, useFound } from '../../../src/stock/SearchList';
import { PRODUCT_AIR, PRODUCT_LABEL, ProductCell, Shelves } from '../../../src/stock/Shelf';
import { goBack } from '../../../src/ui/back';
import { Empty, Loaded } from '../../../src/ui/Loaded';
import { Header, OfflineBand } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { Txt } from '../../../src/ui/Txt';

const Hint = ({ children }: { children: string }) => <Txt weight={700} tint={color.soft} style={{ paddingTop: 14, paddingHorizontal: 20, paddingBottom: 8 }}>{children}</Txt>;

/** Picks the product that a barcode or a supplier's item belongs to. `name` puts the products that sound alike first. */
export default function Bind() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string; item?: string; moving?: string; name?: string; size?: string; from?: string; into?: string; sub?: string }>();
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<ProductRow | null>(null);
  const found = useFound(text);
  const name = params.name ?? '';
  const similar = useSimilar(name, params.size ?? '');
  const what: What = params.item ? { item: params.item } : { code: params.code ?? '', moving: !!params.moving };
  const moving = !!params.item || !!params.moving;
  const ask = '이름이나 바코드로 찾아 주세요';
  return (
    <>
      <Header size={28} title={moving ? '어느 상품으로 옮길까요?' : '어느 상품에 묶을까요?'} back={{ label: '뒤로', go: () => goBack(router, '/scan') }}>
        <SearchBar value={text} onChange={setText} autoFocus={!name} />
      </Header>
      <OfflineBand />
      {text.trim() ? (
        <SearchList found={found} onPick={setPicked} top={<Hint>{found.title}</Hint>} />
      ) : name ? (
        <Loaded query={similar}>
          {(rows) => (
            <Shelves
              data={rows}
              id={(p) => p.id}
              air={PRODUCT_AIR}
              label={PRODUCT_LABEL}
              top={rows.length ? <Hint>이름이 비슷한 상품</Hint> : undefined}
              cell={(p) => <ProductCell product={p} onPress={setPicked} />}
              empty={<Empty title={ask} />}
            />
          )}
        </Loaded>
      ) : (
        <Empty title={ask} />
      )}
      {picked && <BindAsk product={picked} what={what} way={wayOf(params)} onClose={() => setPicked(null)} />}
    </>
  );
}
