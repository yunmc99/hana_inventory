import { countText, type ProductRow } from '@hana/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { type Sort, useCategories, useProducts } from '../../../src/api/hooks';
import { CountSheet } from '../../../src/stock/CountSheet';
import { ScanButton, SearchBar } from '../../../src/stock/SearchBar';
import { SearchList, useFound } from '../../../src/stock/SearchList';
import { PRODUCT_AIR, PRODUCT_LABEL, ProductCell, Shelves } from '../../../src/stock/Shelf';
import { goBack } from '../../../src/ui/back';
import { Icon } from '../../../src/ui/Icon';
import { Empty, Loaded } from '../../../src/ui/Loaded';
import { Press } from '../../../src/ui/Press';
import { Header, OfflineBand } from '../../../src/ui/Screen';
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
  const [picked, setPicked] = useState<ProductRow | null>(null);
  const { sort, name: sortName } = SORTS[order]!;
  const products = useProducts({ category: id, sub, sort });
  const found = useFound(text);
  const searching = !!text.trim();
  return (
    <>
      <Header title={searching ? found.title : category ? `${category.name} ${countText(category.total)}가지` : '재고'} back={{ label: '전체 카테고리로', go: () => goBack(router, '/stock') }}>
        <SearchBar value={text} onChange={setText} right={<ScanButton />} />
        {!searching && (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, marginBottom: -10 }}>
            <ScrollView horizontal role="tablist" showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 20, paddingHorizontal: 20 }}>
              {['', ...(category?.subs ?? [])].map((s) => (
                <Press key={s} accessibilityRole="tab" accessibilityState={{ selected: s === sub }} onPress={() => setSub(s)} style={[styles.tab, s === sub && { borderBottomColor: color.ink }]}>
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
        <SearchList found={found} onPick={setPicked} />
      ) : (
        <Loaded query={products}>
          {(rows) => (
            <Shelves
              data={rows}
              id={(p) => p.id}
              air={PRODUCT_AIR}
              label={PRODUCT_LABEL}
              cell={(p) => <ProductCell product={p} onPress={() => setPicked(p)} />}
              empty={<Empty title="아직 상품이 없어요">{sub ? '상품을 고칠 때 이 종류를 고르세요.' : '새 상품을 넣을 때 이 카테고리를 고르세요.'}</Empty>}
            />
          )}
        </Loaded>
      )}
      {picked && <CountSheet key={picked.id} product={picked} onClose={() => setPicked(null)} />}
    </>
  );
}

const styles = StyleSheet.create({
  tab: { minHeight: 46, justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent' },
  sort: { minHeight: 44, marginLeft: 8, marginRight: 12, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center', gap: 4 },
});
