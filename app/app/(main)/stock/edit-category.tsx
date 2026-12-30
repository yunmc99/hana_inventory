import type { Category } from '@hana/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef } from 'react';
import { useCategories } from '../../../src/api/hooks';
import { EditCategory } from '../../../src/category/EditCategory';
import { goBack } from '../../../src/ui/back';
import { Empty, Loaded } from '../../../src/ui/Loaded';
import { Header } from '../../../src/ui/Screen';

export default function Edit() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const categories = useCategories();
  const leave = () => goBack(router, '/stock/categories');
  // It is gone from the list a moment before this page is: what was typed must not vanish then.
  const last = useRef<Category>(undefined);
  last.current = categories.data?.find((c) => c.id === id && c.id !== 'none') ?? last.current;
  const missing = !categories.data || !last.current;
  return (
    <>
      {missing && <Header title="카테고리 고치기" back={{ label: '뒤로', go: leave }} />}
      <Loaded query={categories}>
        {() => (last.current ? <EditCategory key={id} category={last.current} again={() => router.push({ pathname: '/stock/edit-category', params: { id } })} onLeave={leave} /> : <Empty title="없는 카테고리예요." />)}
      </Loaded>
    </>
  );
}
