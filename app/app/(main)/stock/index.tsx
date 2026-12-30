import { artOf, type Category, countText, type ProductRow } from '@hana/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useAct, useCategories } from '../../../src/api/hooks';
import { api } from '../../../src/api/session';
import { ProductArt } from '../../../src/art/ProductArt';
import { NewCategorySheet } from '../../../src/category/NewCategorySheet';
import { CountSheet } from '../../../src/stock/CountSheet';
import { ScanButton, SearchBar } from '../../../src/stock/SearchBar';
import { SearchList, useFound } from '../../../src/stock/SearchList';
import { Shelves } from '../../../src/stock/Shelf';
import { Loaded } from '../../../src/ui/Loaded';
import { Press, TextButton } from '../../../src/ui/Press';
import { Header, MenuButton, OfflineBand } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Txt } from '../../../src/ui/Txt';

/** Up to three different drawings that stand for a category. */
const faces = (c: Category) => [...new Set([...c.subs.map((sub) => artOf(c.art, sub)), c.art])].slice(0, 3);

function Bay({ category: c, onPress }: { category: Category | null; onPress: () => void }) {
  return (
    <Press testID="bay" accessibilityLabel={c ? `${c.name} ${c.total}가지${c.low ? ` 부족 ${c.low}` : ''}` : '카테고리 추가'} onPress={onPress}>
      <View style={{ height: 82, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', overflow: 'hidden' }}>
        {(c ? faces(c) : (['plus'] as const)).map((art) => <ProductArt key={art} art={art} width={54} style={{ marginHorizontal: -9, marginBottom: -2 }} />)}
      </View>
      <View style={{ height: 64, paddingTop: 8 }}>
        <Txt size={18} weight={800} tight={4} line={1.25} center numberOfLines={1}>{c?.name ?? '카테고리 추가'}</Txt>
        {c && (
          <Txt size={16} tint={color.muted} line={1.35} center>
            {countText(c.total)}가지{c.low > 0 && <Txt size={16} weight={700} tint={color.low} line={1.35}> 부족 {c.low}</Txt>}
          </Txt>
        )}
      </View>
    </Press>
  );
}

export default function Stock() {
  const router = useRouter();
  const toast = useToast();
  const categories = useCategories();
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<ProductRow | null>(null);
  const found = useFound(text);
  const searching = !!text.trim();
  const total = categories.data?.reduce((sum, c) => sum + c.total, 0);
  const remove = useAct((id: string) => api.write('DELETE', `/api/categories/${id}`));
  return (
    <>
      <Header
        title={searching ? found.title : total === undefined ? '재고' : `재고 ${countText(total)}가지`}
        right={
          <>
            {!searching && <TextButton label="카테고리 고치기" weight={700} onPress={() => router.push('/stock/categories')}>고치기</TextButton>}
            <MenuButton />
          </>
        }
      >
        <SearchBar value={text} onChange={setText} right={<ScanButton />} />
      </Header>
      <OfflineBand />
      {searching ? (
        <SearchList found={found} onPick={setPicked} />
      ) : (
        <Loaded query={categories}>
          {(all) => (
            <Shelves
              data={[...all, null]}
              id={(c) => c?.id ?? 'add'}
              air={82}
              label={64}
              cell={(c) => <Bay category={c} onPress={() => (c ? router.push(`/stock/${c.id}`) : setAdding(true))} />}
            />
          )}
        </Loaded>
      )}
      {picked && <CountSheet key={picked.id} product={picked} onClose={() => setPicked(null)} />}
      {adding && <NewCategorySheet onClose={() => setAdding(false)} onCreated={({ id, name }) => toast.show(`${name} 추가함`, () => remove.mutate(id))} />}
    </>
  );
}
