import type { Place } from '@hana/core';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useCategories } from '../api/hooks';
import { Icon } from '../ui/Icon';
import { Press } from '../ui/Press';
import { color } from '../ui/theme';
import { Txt } from '../ui/Txt';
import { PlaceSheet } from './PlaceSheet';

/** One line of the product form that opens the list of categories. */
export function CategoryField({ categoryId, sub, onChange }: Place & { onChange: (place: Place) => void }) {
  const now = useCategories().data?.find((c) => c.id === categoryId);
  const [open, setOpen] = useState(false);
  const text = now ? [now.name, sub].filter(Boolean).join(', ') : '';
  return (
    <>
      <Press accessibilityLabel={`카테고리, ${text || '고르기'}`} onPress={() => setOpen(true)} style={styles.field}>
        <Txt tint={color.muted} style={{ width: 96 }}>카테고리</Txt>
        <Txt size={19} weight={700} tint={text ? color.ink : color.off} style={{ flex: 1 }}>{text || '고르기'}</Txt>
        <Icon name="next" size={24} tint={color.muted} />
      </Press>
      {open && <PlaceSheet title="카테고리 고르기" current={{ categoryId, sub }} onChoose={onChange} onClose={() => setOpen(false)} />}
    </>
  );
}

const styles = StyleSheet.create({
  field: { minHeight: 60, paddingLeft: 20, paddingRight: 14, borderBottomWidth: 1, borderBottomColor: color.line, flexDirection: 'row', alignItems: 'center' },
});
