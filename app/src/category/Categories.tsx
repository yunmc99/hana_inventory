import { countText } from '@hana/core';
import { type Href, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useCategories } from '../api/hooks';
import { ProductArt } from '../art/ProductArt';
import { goBack } from '../ui/back';
import { GoLine } from '../ui/GoLine';
import { Loaded } from '../ui/Loaded';
import { Pill } from '../ui/Press';
import { Footer, Header, OfflineBand } from '../ui/Screen';
import { color } from '../ui/theme';
import { useToast } from '../ui/Toast';
import { NewCategorySheet } from './NewCategorySheet';

/** Every category in one list, to change, delete or add one. Opened from the shelves and from the settings. */
export function Categories({ back }: { back: { label: string; home: Href } }) {
  const router = useRouter();
  const toast = useToast();
  const categories = useCategories();
  const [making, setMaking] = useState(false);
  return (
    <>
      <Header title="카테고리 정리" back={{ label: back.label, go: () => goBack(router, back.home) }} />
      <OfflineBand />
      <View style={{ flex: 1 }}>
        <Loaded query={categories}>
          {(all) => (
            <ScrollView contentContainerStyle={{ paddingBottom: 20 }}>
              {all.filter((c) => c.id !== 'none').map((c) => {
                const total = c.total ? `${countText(c.total)}가지` : '비어 있음';
                return (
                  <GoLine
                    key={c.id}
                    name={c.name}
                    value={total}
                    label={`${c.name} ${total}`}
                    picture={<ProductArt art={c.art} width={34} />}
                    onPress={() => router.push({ pathname: '/stock/edit-category', params: { id: c.id } })}
                  />
                );
              })}
              <View style={{ borderTopWidth: 1, borderTopColor: color.line }} />
            </ScrollView>
          )}
        </Loaded>
      </View>
      <Footer>
        <Pill icon="plus" style={{ flex: 1 }} onPress={() => setMaking(true)}>카테고리 추가</Pill>
      </Footer>
      {making && <NewCategorySheet onClose={() => setMaking(false)} onCreated={({ name }) => toast.show(`${name} 추가함`)} />}
    </>
  );
}
