import type { InvoiceView } from '@hana/core';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useAct, useSuppliers } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { Icon } from '../ui/Icon';
import { Loaded } from '../ui/Loaded';
import { Press, TextButton } from '../ui/Press';
import { OfflineBand, Problem } from '../ui/Screen';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';

/** Which company sent the invoice. */
export function CompanySheet({ invoice, onNew, onClose }: { invoice: InvoiceView; onNew: () => void; onClose: () => void }) {
  const online = useOnline();
  const suppliers = useSuppliers();
  const save = useAct((value: string) => api.write('POST', `/api/invoices/${invoice.id}/problem`, { kind: 'supplier', value }), { quiet: true, done: onClose });
  return (
    <>
      <View style={{ paddingTop: 22, paddingHorizontal: 20, paddingBottom: 10 }}>
        <Title size={25}>어느 거래처예요?</Title>
        {!!invoice.supplierName && <Txt size={18} tint={color.soft}>{`invoice에는 “${invoice.supplierName}”라고 적혀 있어요.`}</Txt>}
      </View>
      <Problem>{save.error?.message}</Problem>
      <OfflineBand />
      <ScrollView style={{ minHeight: 180 }}>
        <Loaded query={suppliers}>
          {(all) =>
            all.map((s) => {
              const now = s.id === invoice.supplier?.id;
              return (
                <Press key={s.id} accessibilityLabel={s.name} accessibilityState={{ selected: now, disabled: !online || save.isPending }} disabled={!online || save.isPending} onPress={() => (now ? onClose() : save.mutate(s.id))} style={styles.row}>
                  <Txt size={20} weight={700} style={{ flex: 1 }}>{s.name}</Txt>
                  {now && <Icon name="check" size={24} />}
                </Press>
              );
            })
          }
        </Loaded>
      </ScrollView>
      <TextButton onPress={onNew} style={{ borderTopWidth: 1, borderTopColor: color.line, minHeight: 60 }}>새 거래처로 추가</TextButton>
    </>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 60, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: color.line },
});
