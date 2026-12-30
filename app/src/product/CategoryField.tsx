import type { Category } from '@hana/core';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useCategories } from '../api/hooks';
import { ProductArt } from '../art/ProductArt';
import { NewCategorySheet } from '../stock/CategorySheet';
import { Icon } from '../ui/Icon';
import { Press, TextButton } from '../ui/Press';
import { Sheet } from '../ui/Sheet';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';

type Kind = { categoryId: string | null; sub: string };
type Props = Kind & { onChange: (kind: Kind) => void };

const Row = ({ name, art, on, onPress }: { name: string; art?: Category['art']; on: boolean; onPress: () => void }) => (
  <Press accessibilityLabel={name} accessibilityState={{ selected: on }} onPress={onPress} style={styles.row}>
    {art && <View style={{ width: 52, alignItems: 'center' }}><ProductArt art={art} width={34} /></View>}
    <Txt size={20} weight={on ? 800 : 600} style={{ flex: 1 }}>{name}</Txt>
    {on && <Icon name="check" size={24} />}
  </Press>
);

/** One line of the form that opens a list: first the category, then its finer kinds. */
export function CategoryField({ categoryId, sub, onChange }: Props) {
  const all = useCategories().data?.filter((c) => c.id !== 'none') ?? [];
  const [open, setOpen] = useState(false);
  const [within, setWithin] = useState<Category | null>(null);
  const [making, setMaking] = useState(false);
  const now = all.find((c) => c.id === categoryId);
  const text = now ? [now.name, sub].filter(Boolean).join(', ') : '';

  const close = () => (setOpen(false), setWithin(null), setMaking(false));
  const choose = (kind: Kind) => (onChange(kind), close());
  return (
    <>
      <Press accessibilityLabel={`카테고리, ${text || '고르기'}`} onPress={() => setOpen(true)} style={styles.field}>
        <Txt tint={color.muted} style={{ width: 96 }}>카테고리</Txt>
        <Txt size={19} weight={700} tint={text ? color.ink : color.off} style={{ flex: 1 }}>{text || '고르기'}</Txt>
        <Icon name="next" size={24} tint={color.muted} />
      </Press>
      {open && (
        <Sheet label="카테고리 고르기" onClose={close}>
          <View style={styles.head}>
            <Title size={25} style={{ flex: 1 }}>{within?.name ?? '카테고리 고르기'}</Title>
            {within ? <TextButton onPress={() => setWithin(null)}>전체 카테고리</TextButton> : <TextButton onPress={() => setMaking(true)}>새로 만들기</TextButton>}
          </View>
          <ScrollView key={within?.id ?? 'all'} style={{ maxHeight: 440, marginHorizontal: -20 }}>
            {within ? (
              <>
                {within.subs.map((s) => <Row key={s} name={s} on={within.id === categoryId && s === sub} onPress={() => choose({ categoryId: within.id, sub: s })} />)}
                <Row name="정하지 않음" on={within.id === categoryId && !sub} onPress={() => choose({ categoryId: within.id, sub: '' })} />
              </>
            ) : (
              all.map((c) => <Row key={c.id} name={c.name} art={c.art} on={c.id === categoryId} onPress={() => (c.subs.length ? setWithin(c) : choose({ categoryId: c.id, sub: '' }))} />)
            )}
          </ScrollView>
          {making && <NewCategorySheet onClose={() => setMaking(false)} onCreated={({ id }) => choose({ categoryId: id, sub: '' })} />}
        </Sheet>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  field: { minHeight: 60, paddingLeft: 20, paddingRight: 14, borderBottomWidth: 1, borderBottomColor: color.line, flexDirection: 'row', alignItems: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginRight: -10 },
  row: { minHeight: 58, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
