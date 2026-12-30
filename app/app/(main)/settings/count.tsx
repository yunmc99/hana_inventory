import { countText, type ProductDetail, type ProductRow, type SetupCount } from '@hana/core';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { productsKey, useCategories, useProducts, useSetup } from '../../../src/api/hooks';
import { keep } from '../../../src/api/keep';
import { ProductArt } from '../../../src/art/ProductArt';
import { Scanner } from '../../../src/scan/Scanner';
import { AllDone } from '../../../src/setup/AllDone';
import { Counting } from '../../../src/setup/Counting';
import { CountSheet } from '../../../src/stock/CountSheet';
import { AboveKeys } from '../../../src/ui/AboveKeys';
import { goBack } from '../../../src/ui/back';
import { Icon } from '../../../src/ui/Icon';
import { Empty, Loaded } from '../../../src/ui/Loaded';
import { Pill, Press } from '../../../src/ui/Press';
import { Header, MenuButton, OfflineBand } from '../../../src/ui/Screen';
import { Sheet } from '../../../src/ui/Sheet';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Title, Txt } from '../../../src/ui/Txt';

/** Counting a whole shop takes days, so the phone remembers the category. */
const PLACE = 'count-category';

type Place = { category: string; product: string | null; visit: number };

type ShelfProps = { place: Place; subs: string[]; next: SetupCount['categories'][number] | undefined; onNext: () => void; onList: () => void; onFix: (p: ProductRow) => void };

function Shelf({ place, subs, next, onNext, onList, onFix }: ShelfProps) {
  const params = { category: place.category, sort: 'name' } as const;
  const products = useProducts(params);
  // Goods of one kind stand together in the shop, so they are counted together.
  const order = useMemo(() => (products.data ? [...products.data].sort((a, b) => rank(subs, a.sub) - rank(subs, b.sub)) : []), [products.data, subs]);
  // What was scanned can be newer than the list on this phone. No other product may be up for counting in its place.
  const [found, setFound] = useState(!place.product);
  if (!found && order.some((p) => p.id === place.product)) setFound(true);
  return (
    <Loaded query={products}>
      {() =>
        found ? (
          <Counting
            list={productsKey(params)}
            products={order}
            start={place.product}
            onFix={onFix}
            finished={next && <Pill height={62} size={21} style={{ flex: 1 }} onPress={onNext}>{`다음, ${next.name} ${countText(next.left)}가지`}</Pill>}
          />
        ) : products.isFetching ? (
          <ActivityIndicator accessibilityLabel="불러오는 중" color={color.ink} style={{ marginTop: 80 }} />
        ) : (
          <Empty title={products.error?.message ?? '스캔한 상품이 이 카테고리에 없어요'}>
            <Pill onPress={onList} style={{ marginTop: 20, alignSelf: 'center', paddingHorizontal: 28 }}>목록 보기</Pill>
          </Empty>
        )
      }
    </Loaded>
  );
}
const rank = (subs: string[], sub: string) => (subs.includes(sub) ? subs.indexOf(sub) : subs.length);

export default function FirstCount() {
  const router = useRouter();
  const toast = useToast();
  const setup = useSetup();
  const categories = useCategories().data?.filter((c) => c.total);
  const [place, setPlace] = useState<Place>({ category: keep.get(PLACE) ?? '', product: null, visit: 0 });
  const [picking, setPicking] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [fixing, setFixing] = useState<ProductRow | null>(null);

  // Leaving for another screen, for example to add a new product, puts the camera away.
  useFocusEffect(useCallback(() => () => setScanning(false), []));

  const go = (category: string, product: string | null = null) => {
    keep.set(PLACE, category);
    setPlace(({ visit }) => ({ category, product, visit: visit + 1 }));
    setPicking(false);
    setScanning(false);
  };
  const found = (p: ProductDetail) => {
    if (p.stoppedAt) {
      setScanning(false);
      return toast.show(`${p.name} 판매 중지한 상품이에요`);
    }
    go(p.categoryId ?? 'none', p.stock === null ? p.id : null);
    if (p.stock !== null) setFixing(p);
  };

  const left = (id: string) => setup.data?.categories.find((c) => c.id === id)?.left ?? 0;
  const leftText = (id: string) => (left(id) ? `${countText(left(id))}가지 남음` : '다 확인함');
  const first = setup.data?.categories[0]?.id;
  const here = categories?.find((c) => c.id === place.category) ?? categories?.find((c) => c.id === first);
  // The first category with work is only chosen once. When it is finished, the person says when to go on.
  useEffect(() => {
    if (here) setPlace((now) => ({ ...now, category: here.id }));
  }, [here?.id]);
  const next = setup.data?.categories.find((c) => c.id !== here?.id);
  const { total = 0, done = 0 } = setup.data ?? {};
  return (
    <>
      <AboveKeys style={scanning && { display: 'none' }}>
        <Header
          title="첫 재고 확인"
          size={26}
          note={setup.data ? `${countText(total)}가지 중 ${countText(done)}가지 확인` : ''}
          back={{ label: '설정으로', go: () => goBack(router, '/settings') }}
          right={
            <>
              {done < total && <Pill tone="light" height={46} size={17} onPress={() => setScanning(true)}>스캔</Pill>}
              <MenuButton />
            </>
          }
        />
        <View style={{ height: 7, backgroundColor: color.line }}><View style={{ width: `${total ? (done / total) * 100 : 0}%`, height: 7, backgroundColor: color.ink }} /></View>
        <OfflineBand />
        <Loaded query={setup}>
          {() =>
            done >= total ? (
              <AllDone title="재고를 다 확인했어요" />
            ) : here ? (
              <>
                <Press accessibilityLabel={`카테고리 바꾸기, ${here.name} ${leftText(here.id)}`} onPress={() => setPicking(true)} style={styles.category}>
                  <Txt size={20} weight={800}>{here.name}</Txt>
                  <Txt tint={color.soft} style={{ flex: 1 }}>{leftText(here.id)}</Txt>
                  <Icon name="down" size={26} />
                </Press>
                <Shelf key={place.visit} place={{ ...place, category: here.id }} subs={here.subs} next={next} onNext={() => next && go(next.id)} onList={() => go(here.id)} onFix={setFixing} />
              </>
            ) : null
          }
        </Loaded>
      </AboveKeys>
      {picking && (
        <Sheet label="카테고리" onClose={() => setPicking(false)}>
          <Title size={25} style={{ marginBottom: 14 }}>카테고리</Title>
          <ScrollView style={{ maxHeight: 500, marginHorizontal: -20, marginBottom: -22 }}>
            {categories?.map((c) => (
              <Press key={c.id} accessibilityLabel={`${c.name}, ${leftText(c.id)}`} accessibilityState={{ selected: c.id === here?.id }} onPress={() => go(c.id)} style={[styles.pick, c.id === here?.id && { backgroundColor: color.air }]}>
                <View style={{ width: 46, alignItems: 'center' }}><ProductArt art={c.art} width={34} /></View>
                <Txt size={19} weight={700} style={{ flex: 1 }}>{c.name}</Txt>
                <Txt weight={left(c.id) ? 700 : 500}>{leftText(c.id)}</Txt>
              </Press>
            ))}
          </ScrollView>
        </Sheet>
      )}
      {fixing && <CountSheet key={fixing.id} product={fixing} onClose={() => setFixing(null)} />}
      {scanning && <Scanner way={{ from: 'count' }} onProduct={found} close={{ label: '목록으로', go: () => setScanning(false) }} />}
    </>
  );
}

const styles = StyleSheet.create({
  category: { minHeight: 56, paddingLeft: 20, paddingRight: 16, borderBottomWidth: 1, borderBottomColor: color.line, flexDirection: 'row', alignItems: 'center', gap: 8 },
  pick: { minHeight: 58, paddingLeft: 16, paddingRight: 20, borderTopWidth: 1, borderTopColor: color.line, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
