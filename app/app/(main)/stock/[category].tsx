import { countText, type ProductRow } from '@hana/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { type Sort, useCategories, useProducts } from '../../../src/api/hooks';
import { wayOf } from '../../../src/product/open';
import { AddSheet } from '../../../src/scan/AddSheet';
import { CountSheet } from '../../../src/stock/CountSheet';
import { PickBar } from '../../../src/stock/PickBar';
import { ScanButton, SearchBar } from '../../../src/stock/SearchBar';
import { SearchList, useFound } from '../../../src/stock/SearchList';
import { PRODUCT_AIR, PRODUCT_LABEL, ProductCell, Shelves } from '../../../src/stock/Shelf';
import { usePicks } from '../../../src/stock/usePicks';
import { goBack, useBackKey } from '../../../src/ui/back';
import { Icon } from '../../../src/ui/Icon';
import { Empty, Loaded } from '../../../src/ui/Loaded';
import { Pill, Press, TextButton } from '../../../src/ui/Press';
import { Footer, Header, OfflineBand } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { Txt } from '../../../src/ui/Txt';

const SORTS: { sort: Sort; name: string }[] = [
  { sort: 'low', name: '적은 순' },
  { sort: 'high', name: '많은 순' },
  { sort: 'name', name: '이름순' },
];

export default function CategoryStock() {
  const router = useRouter();
  const { category: id } = useLocalSearchParams<{ category: string }>();
  const category = useCategories().data?.find((c) => c.id === id);
  const [sub, setSub] = useState('');
  const [order, setOrder] = useState(0);
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<ProductRow | null>(null);
  const { sort, name: sortName } = SORTS[order]!;
  const products = useProducts({ category: id, sub, sort });
  const found = useFound(text);
  const searching = !!text.trim();
  const picks = usePicks();
  useBackKey(picks.on ? picks.stop : undefined);
  const shown = (searching ? found.query.data : products.data) ?? [];
  // Choosing all of what the last tab or the last words showed would choose the wrong goods.
  const old = searching ? found.old : products.isPlaceholderData;
  const all = shown.length > 0 && shown.every((p) => picks.has(p.id));
  const title = searching ? found.title : category ? `${category.name} ${countText(category.total)}가지` : '재고';
  // Goods without a category are on this page too, but nothing is added to them.
  const own = category && id !== 'none' ? category : null;
  const add = (pathname: '/scan' | '/scan/new') => {
    setAdding(false);
    router.push({ pathname, params: wayOf({ from: 'stock', into: id, sub }) });
  };
  const press = picks.on ? picks.toggle : setPicked;
  const back = { label: '전체 카테고리로', go: () => goBack(router, '/stock') };
  return (
    <>
      <Header
        {...(picks.on
          ? {
              title: picks.products.length ? `${countText(picks.products.length)}가지 고름` : '상품을 누르세요',
              back: { label: '그만 고르기', icon: 'close', go: picks.stop },
              right: shown.length > 0 && <TextButton weight={700} disabled={old} onPress={() => (all ? picks.drop(shown) : picks.add(shown))}>{all ? '전부 빼기' : '전부 고르기'}</TextButton>,
            }
          : { title, back })}
      >
        <SearchBar value={text} onChange={setText} right={!picks.on && <ScanButton />} />
        {searching && picks.on && !!found.note && <Txt tint={color.soft} style={{ paddingTop: 10, paddingHorizontal: 20 }}>{found.note}</Txt>}
        {!searching && (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, marginBottom: -10 }}>
            <ScrollView horizontal role="tablist" showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 20, paddingHorizontal: 20 }}>
              {['', ...(category?.subs ?? [])].map((s) => (
                <Press key={s} accessibilityRole="tab" aria-selected={s === sub} onPress={() => setSub(s)} style={[styles.tab, s === sub && { borderBottomColor: color.ink }]}>
                  <Txt size={18} weight={700} tint={s === sub ? color.ink : color.muted}>{s || '전체'}</Txt>
                </Press>
              ))}
            </ScrollView>
            <Press accessibilityLabel={`순서 바꾸기, 지금 ${sortName}`} onPress={() => setOrder((order + 1) % SORTS.length)} style={styles.sort}>
              <Icon name="sort" size={20} width={2} />
              <Txt weight={600}>{sortName}</Txt>
            </Press>
          </View>
        )}
      </Header>
      <OfflineBand />
      {searching ? (
        <SearchList found={found} onPick={press} picked={picks.on ? picks.has : undefined} />
      ) : (
        <Loaded query={products}>
          {(rows) => (
            <Shelves
              data={rows}
              id={(p) => p.id}
              air={PRODUCT_AIR}
              label={PRODUCT_LABEL}
              cell={(p) => <ProductCell product={p} picked={picks.on ? picks.has(p.id) : undefined} onPress={press} />}
              empty={<Empty title="아직 상품이 없어요">{own ? '아래 “상품 추가”를 누르세요.' : '모든 상품에 카테고리가 있어요.'}</Empty>}
            />
          )}
        </Loaded>
      )}
      {picks.on ? (
        <PickBar products={picks.products} here={id} onDone={picks.stop} />
      ) : (
        <Footer>
          <Pill tone="light" style={{ flex: 1 }} onPress={picks.start}>여러 개 고르기</Pill>
          {own && <Pill icon="plus" style={{ flex: 1 }} onPress={() => setAdding(true)}>상품 추가</Pill>}
        </Footer>
      )}
      {adding && own && <AddSheet place={[own.name, sub].filter(Boolean).join(', ')} onScan={() => add('/scan')} onBare={() => add('/scan/new')} onClose={() => setAdding(false)} />}
      {picked && <CountSheet key={picked.id} product={picked} onClose={() => setPicked(null)} />}
    </>
  );
}

const styles = StyleSheet.create({
  tab: { minHeight: 46, justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent' },
  sort: { minHeight: 44, marginLeft: 8, marginRight: 12, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center', gap: 4 },
});
