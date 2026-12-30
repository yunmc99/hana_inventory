import { parsePerBox, pieceSize } from '@hana/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useScanned } from '../../../src/api/hooks';
import { Alike } from '../../../src/product/Alike';
import { homeOf, leave, openFresh, shelfOf, wayOf } from '../../../src/product/open';
import { ProductForm } from '../../../src/product/ProductForm';
import { goBack } from '../../../src/ui/back';
import { color } from '../../../src/ui/theme';
import { Txt } from '../../../src/ui/Txt';

export default function New() {
  const router = useRouter();
  const { code, ...params } = useLocalSearchParams<{ code?: string; from?: string; into?: string; sub?: string }>();
  const way = wayOf({ ...params, from: params.from ?? 'scan' });
  const scanned = useScanned(code ?? null);
  // What an invoice says has to be there when the form opens. Later it would overwrite what is typed.
  if (code && scanned.isPending && scanned.fetchStatus !== 'paused') return <ActivityIndicator accessibilityLabel="불러오는 중" color={color.ink} style={{ marginTop: 160 }} />;
  const known = scanned.data?.product === null ? scanned.data.fromInvoice : null;
  const size = known?.size ?? '';
  return (
    <ProductForm
      title="새 상품"
      back={{ label: '뒤로', go: () => goBack(router, homeOf(way)) }}
      barcode={code}
      initial={{
        ...(known && { name: known.name, size: pieceSize(size), perBox: parsePerBox(size), ...(known.count !== null && known.count > 0 && { count: known.count }) }),
        ...('into' in way && { categoryId: way.into, sub: way.sub }),
      }}
      hint={known?.name}
      // While counting, the next product matters more than a look at this one.
      onSaved={(id) => (way.from === 'count' ? leave(router, way) : openFresh(router, id, way))}
      shelf={'into' in way ? { back: () => router.dismissTo(shelfOf(way)), more: () => router.push(way.from === 'scan' ? homeOf(way) : { pathname: '/scan/new', params: way }) } : undefined}
      above={(form) => (
        <View>
          <Txt tint={color.soft} style={{ paddingTop: 14, paddingBottom: 4, paddingHorizontal: 20 }}>{[code ? `바코드 ${code}` : '바코드 없는 상품', known && `${known.supplier ?? ''} invoice에서 가져왔어요`.trim()].filter(Boolean).join(', ')}</Txt>
          {!!code && <Alike name={form.name} size={form.size} onPress={() => router.push({ pathname: '/scan/bind', params: { code, name: form.name.trim(), size: form.size.trim(), ...way } })} />}
        </View>
      )}
    />
  );
}
