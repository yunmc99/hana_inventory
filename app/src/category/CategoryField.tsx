import type { Place } from '@hana/core';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useCategories } from '../api/hooks';
import { Icon } from '../ui/Icon';
import { Press } from '../ui/Press';
import { color } from '../ui/theme';
import { Txt } from '../ui/Txt';
import { PlaceSheet } from './PlaceSheet';
import { placeText } from './placeText';

/** One line of the product form that opens the list of categories. `note` says why it is filled in already. */
export function CategoryField({ categoryId, sub, note, onChange }: Place & { note?: string; onChange: (place: Place) => void }) {
  const [open, setOpen] = useState(false);
  const text = placeText(useCategories().data, { categoryId, sub });
  return (
    <>
      <Press accessibilityLabel={`카테고리, ${text || '고르기'}`} onPress={() => setOpen(true)} style={[styles.field, !!note && { backgroundColor: color.changed }]}>
        <Txt tint={color.muted} style={{ width: 96 }}>카테고리</Txt>
        <View style={{ flex: 1, paddingVertical: 8 }}>
          <Txt size={19} weight={700} tint={text ? color.ink : color.off}>{text || '고르기'}</Txt>
          {!!note && <Txt size={16} tint={color.soft}>{note}</Txt>}
        </View>
        <Icon name="next" size={24} tint={color.muted} />
      </Press>
      {open && <PlaceSheet title="카테고리 고르기" current={{ categoryId, sub }} onChoose={onChange} onClose={() => setOpen(false)} />}
    </>
  );
}

const styles = StyleSheet.create({
  field: { minHeight: 60, paddingLeft: 20, paddingRight: 14, borderBottomWidth: 1, borderBottomColor: color.line, flexDirection: 'row', alignItems: 'center' },
});
