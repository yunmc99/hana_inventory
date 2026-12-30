import { type Category, countText, type Place } from '@hana/core';
import { type ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useCategories } from '../api/hooks';
import { ProductArt } from '../art/ProductArt';
import { Icon } from '../ui/Icon';
import { Press, TextButton } from '../ui/Press';
import { Sheet } from '../ui/Sheet';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';
import { NewCategorySheet } from './NewCategorySheet';

type Props = {
  title: string;
  note?: string;
  /** Where the products are now. */
  current?: Place;
  /** The category on the screen behind. It comes first, because often only the finer kind is wrong. */
  here?: string;
  /** A category nothing can go to, because it is about to be deleted. */
  without?: string;
  /** `name` is the category's. The panel is closed by then. */
  onChoose: (place: Place, name: string) => void;
  onClose: () => void;
};

const Row = ({ name, value, picture, on = false, onPress }: { name: string; value?: string; picture?: ReactNode; on?: boolean; onPress: () => void }) => (
  <Press accessibilityLabel={[name, value].filter(Boolean).join(' ')} accessibilityState={{ selected: on }} onPress={onPress} style={styles.row}>
    {picture && <View style={{ width: 52, alignItems: 'center' }}>{picture}</View>}
    <Txt size={20} weight={on ? 800 : 600} style={{ flex: 1 }}>{name}</Txt>
    {!!value && <Txt tint={color.muted}>{value}</Txt>}
    {on && <Icon name="check" size={24} />}
  </Press>
);

/** Asks where products belong: first the category, then one of its finer kinds. */
export function PlaceSheet({ title, note, current, here, without, onChoose, onClose }: Props) {
  const all = useCategories().data?.filter((c) => c.id !== 'none' && c.id !== without) ?? [];
  const [within, setWithin] = useState<Category | null>(null);
  const [making, setMaking] = useState(false);
  const now = all.find((c) => c.id === here);
  const choose = (c: Pick<Category, 'id' | 'name'>, sub: string) => (onClose(), onChoose({ categoryId: c.id, sub }, c.name));
  const open = (c: Category) => (c.subs.length ? setWithin(c) : choose(c, ''));
  return (
    <Sheet label={title} onClose={onClose}>
      <View style={styles.head}>
        <Title size={25} style={{ flex: 1 }}>{within?.name ?? title}</Title>
        {within && <TextButton onPress={() => setWithin(null)}>전체 카테고리</TextButton>}
      </View>
      {note && !within && <Txt tint={color.soft} line={1.5} style={{ marginTop: -2, marginBottom: 10 }}>{note}</Txt>}
      <ScrollView key={within?.id ?? 'all'} style={{ maxHeight: 440, marginHorizontal: -20 }}>
        {within ? (
          <>
            {within.subs.map((s) => <Row key={s} name={s} on={within.id === current?.categoryId && s === current.sub} onPress={() => choose(within, s)} />)}
            <Row name="정하지 않음" on={within.id === current?.categoryId && !current.sub} onPress={() => choose(within, '')} />
          </>
        ) : (
          <>
            {!!now?.subs.length && <Row name="여기서 종류만 바꾸기" picture={<ProductArt art={now.art} width={34} />} onPress={() => setWithin(now)} />}
            {all.filter((c) => c.id !== here).map((c) => (
              <Row key={c.id} name={c.name} value={`${countText(c.total)}가지`} on={c.id === current?.categoryId} picture={<ProductArt art={c.art} width={34} />} onPress={() => open(c)} />
            ))}
            <Row name="새 카테고리 만들기" picture={<Icon name="plus" size={26} />} onPress={() => setMaking(true)} />
          </>
        )}
      </ScrollView>
      {making && <NewCategorySheet onClose={() => setMaking(false)} onCreated={(made) => choose(made, '')} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginRight: -10 },
  row: { minHeight: 58, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: color.line, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
