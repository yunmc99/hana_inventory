import type { FromInvoice, ProductRow } from '@hana/core';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProductPicture } from '../art/ProductPicture';
import { IconButton, Pill, Press } from '../ui/Press';
import { MenuButton } from '../ui/Screen';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';

type Props = { code: string; suggest: ProductRow | null; fromInvoice: FromInvoice | null; onNew: () => void; onBind: () => void; onSuggest: () => void; onClose: () => void };

/** Rises over the camera when nobody has seen this barcode before. */
export function Unknown({ code, suggest, fromInvoice, onNew, onBind, onSuggest, onClose }: Props) {
  const { top, bottom } = useSafeAreaInsets();
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={[styles.sight, { paddingTop: top + 12 }]}>
        <IconButton icon="back" label="카메라로" tint={color.white} onPress={onClose} style={styles.round} />
        <MenuButton tint={color.white} style={styles.round} />
      </View>
      <ScrollView style={styles.sheet} contentContainerStyle={{ flexGrow: 1, paddingTop: 26, paddingHorizontal: 20, paddingBottom: bottom + 18 }}>
        <Title size={30}>처음 보는 바코드예요</Title>
        <Txt tint={color.muted} style={{ marginTop: 4, marginBottom: 18 }}>{code}</Txt>
        {fromInvoice && (
          <View style={{ marginBottom: 18 }}>
            <Txt size={18} weight={700}>{`${fromInvoice.supplier ?? ''} invoice에 있어요`.trim()}</Txt>
            <Txt tint={color.soft}>{[fromInvoice.name, fromInvoice.size].filter(Boolean).join(', ')}</Txt>
          </View>
        )}
        {suggest && (
          <Press accessibilityLabel={`${[suggest.name, suggest.size].filter(Boolean).join(' ')}에 묶기`} onPress={onSuggest} style={styles.suggest}>
            <View style={{ flex: 1, paddingVertical: 14 }}>
              <Txt tint={color.soft}>낱개 상품이 이거예요?</Txt>
              <Txt size={20} weight={700}>{suggest.name}</Txt>
              {!!suggest.size && <Txt>{suggest.size}</Txt>}
              <Txt weight={700} style={{ marginTop: 6, textDecorationLine: 'underline' }}>이 상품에 묶기</Txt>
            </View>
            <ProductPicture product={suggest} width={78} />
          </Press>
        )}
        <View style={{ marginTop: 'auto', gap: 10 }}>
          <Pill icon="plus" height={62} onPress={onNew}>새 상품으로 등록</Pill>
          <Pill tone="light" height={62} onPress={onBind}>있는 상품에 묶기</Pill>
        </View>
        <Txt size={16} tint={color.muted} center line={1.5} style={{ marginTop: 12 }}>이름이나 바코드만 다른 같은 상품이면 묶으세요</Txt>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sight: { flexShrink: 1, height: 306, minHeight: 90, paddingHorizontal: 12, flexDirection: 'row', justifyContent: 'space-between' },
  round: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(20,28,32,0.55)' },
  sheet: { flex: 1, minHeight: 400, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: color.white },
  suggest: { marginBottom: 18, paddingHorizontal: 18, borderRadius: 4, overflow: 'hidden', backgroundColor: color.air, flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
});
