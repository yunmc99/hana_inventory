import { formatMoney, type InvoiceRow } from '@hana/core';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useInvoices } from '../../../src/api/hooks';
import { goBack } from '../../../src/ui/back';
import { dayText } from '../../../src/ui/date';
import { Icon } from '../../../src/ui/Icon';
import { Empty, Loaded } from '../../../src/ui/Loaded';
import { Press } from '../../../src/ui/Press';
import { Header, OfflineBand } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { Txt } from '../../../src/ui/Txt';

function Past({ invoice: v, onPress }: { invoice: InvoiceRow; onPress: () => void }) {
  const name = v.supplier ?? 'invoice';
  const day = dayText(v.doneAt);
  const total = v.total === null ? '' : formatMoney(v.total);
  const later = v.left ? `나중에 정할 것 ${v.left}개` : '';
  return (
    <Press accessibilityLabel={[name, day, total, later].filter(Boolean).join(', ')} onPress={onPress} style={styles.row}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt size={19} weight={700} line={1.3} numberOfLines={1}>{name}</Txt>
        <Txt size={16} tint={color.soft}>{`${day} 입고`}</Txt>
        {!!later && <Txt size={16} weight={600} tint={color.low}>{later}</Txt>}
      </View>
      <Txt size={20} weight={700} style={{ flexShrink: 0 }}>{total}</Txt>
      <Icon name="next" size={24} tint={color.muted} />
    </Press>
  );
}

/** Every invoice that is in the stock, the newest first. */
export default function PastInvoices() {
  const router = useRouter();
  const invoices = useInvoices();
  return (
    <View style={{ flex: 1, backgroundColor: color.white }}>
      <Header title="지난 입고" back={{ label: '뒤로', go: () => goBack(router, '/receive') }} />
      <OfflineBand />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 60 }}>
        <Loaded query={invoices}>
          {(all) => {
            const past = all.filter((v) => v.state === 'done');
            return past.length ? past.map((v) => <Past key={v.id} invoice={v} onPress={() => router.push(`/receive/${v.id}`)} />) : <Empty title="아직 입고한 invoice가 없어요" />;
          }}
        </Loaded>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 70, paddingVertical: 9, paddingLeft: 20, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: color.line },
});
