import { formatMoney, type HistoryRow, type ProductDetail } from '@hana/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useAct, useProduct, useSaveStock } from '../../../src/api/hooks';
import { api, useOnline } from '../../../src/api/session';
import { ProductPicture } from '../../../src/art/ProductPicture';
import { type From, fromOf, HOME, leave } from '../../../src/product/open';
import { Top } from '../../../src/product/Top';
import { useCount } from '../../../src/stock/useCount';
import { goBack } from '../../../src/ui/back';
import { CountBox } from '../../../src/ui/CountBox';
import { dayText } from '../../../src/ui/date';
import { Loaded } from '../../../src/ui/Loaded';
import { Pill, TextButton } from '../../../src/ui/Press';
import { Footer, Header, OfflineBand } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { Title, Txt } from '../../../src/ui/Txt';

const codesText = (n: number) => (n > 1 ? `바코드 ${n}개 묶임` : n ? '바코드 1개' : '바코드 없음');

function Bought({ row }: { row: HistoryRow }) {
  return (
    <View testID="bought" style={styles.row}>
      <Txt tint={color.muted} style={{ width: 88 }}>{dayText(row.date)}</Txt>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt size={19} weight={700} line={1.35}>{row.supplier}</Txt>
        {!!row.qtyText && <Txt tint={color.muted}>{row.qtyText}</Txt>}
      </View>
      {row.eachPrice !== null && <Txt weight={600}>개당 {formatMoney(row.eachPrice)}</Txt>}
    </View>
  );
}

function Product({ product: p, from }: { product: ProductDetail; from: From }) {
  const router = useRouter();
  const online = useOnline();
  const count = useCount(p.stock);
  const save = useSaveStock(count.reset);
  const resume = useAct(() => api.write('POST', `/api/products/${p.id}/resume`));
  const edited = count.touched;
  return (
    <>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1 }}>
        <Top
          title={p.name}
          back={{ label: from === 'scan' ? '카메라로' : '뒤로', go: () => goBack(router, HOME[from]) }}
          action={<TextButton onPress={() => router.push({ pathname: '/product/edit', params: { id: p.id, from } })}>고치기</TextButton>}
          picture={<ProductPicture product={p} width={96} />}
        >
          {!!p.size && <Txt tint={color.soft}>{p.size}</Txt>}
          <Txt tint={color.soft}>{codesText(p.barcodes.length)}</Txt>
          {p.price !== null && <Txt tint={color.soft}>판매가 {formatMoney(p.price)}</Txt>}
        </Top>
        <OfflineBand />
        {p.stoppedAt && (
          <View style={styles.stopped}>
            <Txt weight={700} style={{ flex: 1 }}>판매 중지한 상품이에요</Txt>
            <Pill tone="white" height={48} size={17} busy={resume.isPending} disabled={!online} onPress={() => resume.mutate(undefined)} style={{ paddingHorizontal: 20 }}>다시 팔기</Pill>
          </View>
        )}
        <View style={{ paddingTop: 10, paddingHorizontal: 20, paddingBottom: 20 }}><CountBox count={count} perBox={p.perBox} /></View>
        {p.history.length > 0 && (
          <>
            <View style={styles.head}>
              <Title size={20}>산 기록</Title>
              <Txt tint="#4D6470">{p.history.length}번</Txt>
            </View>
            {p.history.map((row, i) => <Bought key={i} row={row} />)}
          </>
        )}
        <View style={{ height: 24 }} />
      </ScrollView>
      {edited ? (
        <Footer>
          <Pill tone="light" style={{ width: 112 }} onPress={count.reset}>취소</Pill>
          <Pill style={{ flex: 1 }} busy={save.isPending} disabled={!online || !count.change} onPress={() => save.mutate({ product: p, change: count.change! })}>개수 저장</Pill>
        </Footer>
      ) : from === 'scan' ? (
        <Footer>
          <Pill icon="scan" style={{ flex: 1 }} onPress={() => leave(router, 'scan')}>다음 스캔</Pill>
        </Footer>
      ) : null}
    </>
  );
}

export default function ProductPage() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string; from?: string }>();
  const from = fromOf(params.from);
  const product = useProduct(params.id);
  return (
    <>
      {!product.data && <Header title="상품" back={{ label: '뒤로', go: () => goBack(router, HOME[from]) }} />}
      <Loaded query={product}>{(p) => <Product key={p.id} product={p} from={from} />}</Loaded>
    </>
  );
}

const styles = StyleSheet.create({
  stopped: { paddingVertical: 12, paddingLeft: 20, paddingRight: 16, backgroundColor: color.yellow, flexDirection: 'row', alignItems: 'center', gap: 12 },
  head: { paddingVertical: 10, paddingHorizontal: 20, backgroundColor: color.air, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  row: { minHeight: 64, paddingVertical: 8, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: color.line, flexDirection: 'row', alignItems: 'center' },
});
