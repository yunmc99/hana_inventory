import { type BoughtRow, countText, formatMoney, type PastDeal, type SupplierDetail } from '@hana/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { FlatList, Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAct, useSupplier } from '../../../src/api/hooks';
import { api, useOnline } from '../../../src/api/session';
import { ProductPicture } from '../../../src/art/ProductPicture';
import { Mark } from '../../../src/order/Pick';
import { lastText, pieceText } from '../../../src/order/words';
import { SearchBar } from '../../../src/stock/SearchBar';
import { Box, Note } from '../../../src/supplier/Box';
import { PriceSheet } from '../../../src/supplier/PriceSheet';
import { goBack } from '../../../src/ui/back';
import { dayText } from '../../../src/ui/date';
import { Icon } from '../../../src/ui/Icon';
import { Empty, Loaded } from '../../../src/ui/Loaded';
import { IconButton, Pill, Press } from '../../../src/ui/Press';
import { Header, MenuButton, OfflineBand } from '../../../src/ui/Screen';
import { Shade } from '../../../src/ui/Shade';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Title, Txt } from '../../../src/ui/Txt';

const Fact = ({ label, children, button }: { label: string; children: ReactNode; button?: ReactNode }) => (
  <View style={styles.fact}>
    <Txt tint={color.muted} style={{ width: 58 }}>{label}</Txt>
    <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
    {button}
  </View>
);

function About({ supplier: s, back }: { supplier: SupplierDetail; back: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const { top } = useSafeAreaInsets();
  const resume = useAct(() => api.write('POST', `/api/suppliers/${s.id}/resume`), { done: () => toast.show(`${s.name} 다시 거래함`) });
  const edit = () => router.push({ pathname: '/suppliers/edit', params: { id: s.id } });
  const terms = [s.minOrder !== null && `최소 주문 ${formatMoney(s.minOrder)}`, s.shipFee !== null && `배송비 ${formatMoney(s.shipFee)}`].filter(Boolean).join(', ');
  return (
    <>
      <View style={[styles.top, { minHeight: 142 + top, paddingTop: top + 8 }]}>
        <Shade height={20 + top} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingLeft: 4, paddingRight: 8 }}>
          <IconButton icon="back" label="뒤로" onPress={back} />
          <MenuButton />
        </View>
        <View style={{ marginTop: 4, marginLeft: 20, marginRight: 176, paddingBottom: 16, alignItems: 'flex-start' }}>
          <Title size={s.name.length > 16 ? 20 : s.name.length > 8 ? 24 : 29}>{s.name}</Title>
          <View style={{ marginTop: 5 }}>{s.stopped ? <Txt size={16} tint={color.muted}>거래 중지</Txt> : <Note note={s.note} />}</View>
        </View>
        <View style={{ position: 'absolute', right: 34, bottom: 0, width: 126 }}><Box pictures={s.pictures} height={50} /></View>
      </View>
      <OfflineBand />
      {s.stopped && (
        <View style={styles.stopped}>
          <Txt weight={700} style={{ flex: 1 }}>발주할 때 안 나와요</Txt>
          <Pill tone="white" height={48} size={17} busy={resume.isPending} disabled={!online} onPress={() => resume.mutate(undefined)} style={{ paddingHorizontal: 20 }}>다시 거래하기</Pill>
        </View>
      )}
      <Fact label="이메일" button={<Pill tone={s.email ? 'light' : 'dark'} height={44} size={17} style={{ paddingHorizontal: 16 }} onPress={edit}>{s.email ? '고치기' : '이메일 넣기'}</Pill>}>
        {s.email ? (
          <>
            <Txt size={18} weight={600} line={1.35} numberOfLines={2}>{s.email}</Txt>
            <Txt size={16} line={1.35} tint={color.soft}>{s.emailLang === 'en' ? '영어로 보냄' : '한글로 보냄'}</Txt>
          </>
        ) : (
          <Txt size={18} weight={600} line={1.35} tint={color.warn}>발주 이메일을 못 보내요</Txt>
        )}
      </Fact>
      {!!s.phone && (
        <Fact label="전화" button={<Pill tone="light" height={44} size={17} style={{ paddingHorizontal: 16 }} onPress={() => void Linking.openURL(`tel:${s.phone!.replace(/[^\d+]/g, '')}`)}>전화하기</Pill>}>
          <Txt size={18} weight={600}>{s.phone}</Txt>
        </Fact>
      )}
      {!!terms && <Fact label="조건"><Txt size={18} weight={600} line={1.4}>{terms}</Txt></Fact>}
      {!!s.memo && <Fact label="메모"><Txt size={18} weight={600} line={1.4}>{s.memo}</Txt></Fact>}
    </>
  );
}

const Tab = ({ children, on, onPress }: { children: string; on: boolean; onPress: () => void }) => (
  <Press accessibilityRole="tab" accessibilityLabel={children} aria-selected={on} onPress={onPress} style={[styles.tab, on && { borderBottomColor: color.ink }]}>
    <Txt size={20} weight={800} tint={on ? color.ink : color.muted}>{children}</Txt>
  </Press>
);

const Item = ({ row, onPress }: { row: BoughtRow; onPress: () => void }) => {
  const price = pieceText(row);
  const each = price.startsWith('$');
  const about = lastText(row) ?? (row.code && `상품코드 ${row.code}`);
  return (
    <Press testID="item" accessibilityLabel={`${row.name}, ${each ? `개당 ${price}` : price}, 가격 고치기`} onPress={onPress} style={styles.item}>
      <View style={{ width: 50, alignItems: 'center' }}><ProductPicture product={{ ...row, id: row.productId ?? row.itemId }} width={44} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt size={19} weight={700} line={1.3}>{row.name}</Txt>
        {!!about && <Txt size={16} line={1.35} tint={color.soft}>{about}</Txt>}
      </View>
      <Txt size={each ? 23 : 17} weight={each ? 800 : 600} style={{ flexShrink: 0 }}>{price}</Txt>
    </Press>
  );
};

const LINE_STATE = { open: '오는 중', out: '품절', closed: '안 옴', done: null };

function Deal({ deal: d }: { deal: PastDeal }) {
  const [open, setOpen] = useState(false);
  return (
    <View testID="deal" style={{ borderBottomWidth: 1, borderBottomColor: color.line }}>
      <Press aria-expanded={open} onPress={() => setOpen(!open)} style={styles.deal}>
        <View style={{ flex: 1 }}>
          <Txt size={19} weight={700} line={1.35}>{dayText(d.date)}</Txt>
          <Txt size={16} line={1.35} tint={color.soft}>{`${d.kind === 'order' ? '발주' : '입고'} ${countText(d.lines.length)}가지`}</Txt>
        </View>
        {d.coming && <Mark>오는 중</Mark>}
        <View style={open && { transform: [{ rotate: '180deg' }] }}><Icon name="down" size={24} tint={color.muted} /></View>
      </Press>
      {open && (
        <View style={{ paddingTop: 2, paddingBottom: 10, paddingLeft: 14, paddingRight: 20, backgroundColor: color.air }}>
          {d.lines.map((l, i) => (
            <View key={i} style={{ minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 40, alignItems: 'center' }}><ProductPicture product={l} width={36} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt weight={600} line={1.35}>{l.name}</Txt>
                {l.state && !!LINE_STATE[l.state] && !d.lines.every((x) => x.state === 'open') && <Txt size={16} line={1.35} tint={color.soft}>{LINE_STATE[l.state]!}</Txt>}
              </View>
              <Txt weight={700} style={{ flexShrink: 0 }}>{[l.qtyText, l.eachPrice !== null && `개당 ${formatMoney(l.eachPrice)}`].filter(Boolean).join(', ')}</Txt>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

type Row = { kind: 'tabs' } | { kind: 'item'; row: BoughtRow } | { kind: 'deal'; deal: PastDeal; year: string | null } | { kind: 'empty'; title: string; more?: string };

const MANY = 5;

function Company({ supplier: s, back }: { supplier: SupplierDetail; back: () => void }) {
  const [tab, setTab] = useState<'items' | 'deals'>('items');
  const [q, setQ] = useState('');
  const [pricing, setPricing] = useState<BoughtRow | null>(null);
  const many = s.bought.length > MANY;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? s.bought.filter((r) => words.every((w) => `${r.name} ${r.itemName} ${r.code ?? ''}`.toLowerCase().includes(w))) : s.bought;

  const thisYear = String(new Date().getFullYear());
  const yearOf = (d: PastDeal | undefined) => d?.date?.slice(0, 4) ?? thisYear;
  const rows: Row[] =
    tab === 'items'
      ? hits.length
        ? hits.map((row) => ({ kind: 'item', row }))
        : [s.bought.length ? { kind: 'empty', title: '이 회사에서 산 적이 없는 상품이에요.' } : { kind: 'empty', title: '아직 산 상품이 없어요.', more: '발주하거나 invoice를 넣으면 여기에 나와요.' }]
      : s.past.length
        ? s.past.map((deal, i) => ({ kind: 'deal', deal, year: yearOf(deal) === yearOf(s.past[i - 1]) ? null : yearOf(deal) }))
        : [{ kind: 'empty', title: '아직 거래한 기록이 없어요.' }];
  return (
    <>
      <FlatList
        data={[{ kind: 'tabs' }, ...rows] as Row[]}
        keyExtractor={(r, i) => (r.kind === 'item' ? r.row.itemId : `${tab} ${i}`)}
        stickyHeaderIndices={[1]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={12}
        ListHeaderComponent={<About supplier={s} back={back} />}
        contentContainerStyle={{ paddingBottom: 32 }}
        renderItem={({ item: r }) => {
          if (r.kind === 'item') return <Item row={r.row} onPress={() => setPricing(r.row)} />;
          if (r.kind === 'empty') return <Empty title={r.title}>{r.more}</Empty>;
          if (r.kind === 'deal')
            return (
              <>
                {r.year && <Title size={18} style={{ paddingTop: 16, paddingHorizontal: 20, paddingBottom: 6 }}>{`${r.year}년`}</Title>}
                <Deal deal={r.deal} />
              </>
            );
          return (
            <View style={{ backgroundColor: color.white }}>
              <View role="tablist" style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: color.line }}>
                <Tab on={tab === 'items'} onPress={() => setTab('items')}>{`산 상품 ${countText(s.bought.length)}`}</Tab>
                <Tab on={tab === 'deals'} onPress={() => setTab('deals')}>지난 거래</Tab>
              </View>
              {tab === 'items' && many && <View style={{ paddingTop: 4, paddingBottom: 6 }}><SearchBar label="이 회사 상품 찾기" placeholder="상품 이름, 상품코드" value={q} onChange={setQ} /></View>}
              {tab === 'items' && hits.length > 0 && <Txt size={16} tint={color.muted} style={{ paddingTop: 6, paddingHorizontal: 20, textAlign: 'right' }}>개당</Txt>}
            </View>
          );
        }}
      />
      {pricing && <PriceSheet row={pricing} onClose={() => setPricing(null)} />}
    </>
  );
}

export default function SupplierPage() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const supplier = useSupplier(id);
  const back = () => goBack(router, '/suppliers');
  return (
    <>
      {!supplier.data && <Header title="거래처" back={{ label: '뒤로', go: back }} />}
      <Loaded query={supplier}>{(s) => <Company key={s.id} supplier={s} back={back} />}</Loaded>
    </>
  );
}

const styles = StyleSheet.create({
  top: { backgroundColor: color.air, overflow: 'hidden' },
  stopped: { paddingVertical: 12, paddingLeft: 20, paddingRight: 16, backgroundColor: color.yellow, flexDirection: 'row', alignItems: 'center', gap: 12 },
  fact: { minHeight: 60, paddingVertical: 8, paddingLeft: 20, paddingRight: 14, borderBottomWidth: 1, borderBottomColor: color.line, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: color.white },
  tab: { flex: 1, minHeight: 52, paddingTop: 4, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 4, borderBottomColor: 'transparent' },
  item: { minHeight: 70, paddingVertical: 6, paddingLeft: 14, paddingRight: 20, borderBottomWidth: 1, borderBottomColor: color.line, flexDirection: 'row', alignItems: 'center', gap: 10 },
  deal: { minHeight: 66, paddingVertical: 6, paddingLeft: 20, paddingRight: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
