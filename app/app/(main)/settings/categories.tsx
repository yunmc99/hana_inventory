import { type Category, type CategoryInput, countText } from '@hana/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useAct, useCategories } from '../../../src/api/hooks';
import { api, useOnline } from '../../../src/api/session';
import { ProductArt } from '../../../src/art/ProductArt';
import { CategorySheet, NewCategorySheet } from '../../../src/stock/CategorySheet';
import { goBack } from '../../../src/ui/back';
import { GoLine } from '../../../src/ui/GoLine';
import { Loaded } from '../../../src/ui/Loaded';
import { Pill, TextButton } from '../../../src/ui/Press';
import { Footer, Header, OfflineBand } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Txt } from '../../../src/ui/Txt';

const patch = ({ id, ...form }: CategoryInput & { id: string }) => api.write('PATCH', `/api/categories/${id}`, form).then(() => ({ id }));

function Edit({ category: c, onClose }: { category: Category; onClose: () => void }) {
  const toast = useToast();
  const online = useOnline();
  const [{ id, name, art }] = useState(c);
  const back = useAct(patch, { done: () => toast.show('되돌림') });
  const again = useAct((form: CategoryInput) => api.write('POST', '/api/categories', form), { done: () => toast.show(`${name} 되돌림`) });
  const erase = useAct(() => api.write('DELETE', `/api/categories/${id}`), {
    quiet: true,
    done: () => {
      onClose();
      toast.show(`${name} 지움`, () => again.mutate({ name, art }));
    },
  });
  return (
    <CategorySheet
      title="카테고리 고치기"
      first={{ name, art }}
      yes="저장"
      onSave={(form) => patch({ id, ...form })}
      onDone={() => {
        onClose();
        toast.show('저장함', () => back.mutate({ id, name, art }));
      }}
      onClose={onClose}
    >
      {c.total ? (
        <Txt size={16} line={1.5} center tint={color.soft} style={{ marginTop: 14 }}>상품 {countText(c.total)}가지를 다른 카테고리로 옮기면 지울 수 있어요.</Txt>
      ) : (
        <TextButton tint={color.warn} size={18} weight={700} onPress={() => online && !erase.isPending && erase.mutate(undefined)} style={{ marginTop: 8, marginBottom: -8, alignSelf: 'center' }}>카테고리 지우기</TextButton>
      )}
      {erase.error && <Txt role="alert" weight={600} center tint={color.warn} style={{ marginTop: 10 }}>{erase.error.message}</Txt>}
    </CategorySheet>
  );
}

export default function Categories() {
  const router = useRouter();
  const toast = useToast();
  const categories = useCategories();
  const [picked, setPicked] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const now = categories.data?.find((c) => c.id === picked);
  return (
    <>
      <Header title="카테고리 정리" back={{ label: '설정으로', go: () => goBack(router, '/settings') }} />
      <OfflineBand />
      <View style={{ flex: 1 }}>
        <Loaded query={categories}>
          {(all) => (
            <ScrollView contentContainerStyle={{ paddingBottom: 20 }}>
              {all.filter((c) => c.id !== 'none').map((c) => {
                const total = c.total ? `${countText(c.total)}가지` : '비어 있음';
                return <GoLine key={c.id} name={c.name} value={total} label={`${c.name} ${total}`} picture={<ProductArt art={c.art} width={34} />} onPress={() => setPicked(c.id)} />;
              })}
              <View style={{ borderTopWidth: 1, borderTopColor: color.line }} />
            </ScrollView>
          )}
        </Loaded>
      </View>
      <Footer>
        <Pill style={{ flex: 1 }} onPress={() => setMaking(true)}>카테고리 추가</Pill>
      </Footer>
      {now && <Edit key={now.id} category={now} onClose={() => setPicked(null)} />}
      {making && <NewCategorySheet onClose={() => setMaking(false)} onCreated={({ name }) => toast.show(`${name} 추가함`)} />}
    </>
  );
}
