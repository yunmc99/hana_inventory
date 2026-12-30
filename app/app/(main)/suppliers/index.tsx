import { countText, type SupplierRow } from '@hana/core';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSuppliers } from '../../../src/api/hooks';
import { Box, Note, noteText } from '../../../src/supplier/Box';
import { Icon } from '../../../src/ui/Icon';
import { Loaded } from '../../../src/ui/Loaded';
import { Press } from '../../../src/ui/Press';
import { Header, OfflineBand } from '../../../src/ui/Screen';
import { Shade } from '../../../src/ui/Shade';
import { color } from '../../../src/ui/theme';
import { Title, Txt } from '../../../src/ui/Txt';

/** Two boxes to a shelf. `null` is the place for a new company. */
function Shelves({ cells }: { cells: (SupplierRow | null)[] }) {
  const router = useRouter();
  const rows = cells.flatMap((cell, i) => (i % 2 ? [] : [[cell, cells[i + 1]]]));
  return rows.map((row, i) => (
    <View key={i} style={{ flexDirection: 'row' }}>
      <View style={styles.sky}><Shade /></View>
      {row.map((s, side) =>
        s === undefined ? (
          <View key={side} style={styles.cell} />
        ) : s === null ? (
          <Press key={side} accessibilityLabel="거래처 추가" onPress={() => router.push('/suppliers/edit')} style={styles.cell}>
            <View style={styles.stand}>
              <View style={styles.add}><Icon name="plus" size={34} tint={color.cartonInk} /></View>
            </View>
            <View style={styles.note}><Txt weight={700}>거래처 추가</Txt></View>
          </Press>
        ) : (
          <Press key={side} accessibilityLabel={`${s.name}, ${s.stopped ? '거래 중지' : noteText(s.note)}`} onPress={() => router.push(`/suppliers/${s.id}`)} style={[styles.cell, s.stopped && { opacity: 0.5 }]}>
            <View style={styles.stand}><Box name={s.name} pictures={s.pictures} height={82} /></View>
            <View style={styles.note}>{s.stopped ? <Txt size={16} tint={color.muted}>거래 중지</Txt> : <Note note={s.note} />}</View>
          </Press>
        ),
      )}
    </View>
  ));
}

export default function Suppliers() {
  const suppliers = useSuppliers();
  const live = suppliers.data?.filter((s) => !s.stopped);
  return (
    <>
      <Header title={live ? `거래처 ${countText(live.length)}` : '거래처'} size={29} />
      <OfflineBand />
      <View style={{ flex: 1 }}>
        <Loaded query={suppliers}>
          {(all) => {
            const stopped = all.filter((s) => s.stopped);
            return (
              <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
                <Shelves cells={[...all.filter((s) => !s.stopped), null]} />
                {stopped.length > 0 && (
                  <>
                    <Title size={20} style={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12 }}>{`거래 중지 ${stopped.length}`}</Title>
                    <Shelves cells={stopped} />
                  </>
                )}
              </ScrollView>
            );
          }}
        </Loaded>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  sky: { position: 'absolute', left: 0, right: 0, top: 0, height: 140, backgroundColor: color.air },
  cell: { flex: 1, minWidth: 0, height: 186, paddingHorizontal: 12 },
  stand: { height: 140, justifyContent: 'flex-end' },
  add: { height: 82, borderWidth: 2, borderStyle: 'dashed', borderColor: color.plank, borderTopLeftRadius: 2, borderTopRightRadius: 2, alignItems: 'center', justifyContent: 'center' },
  note: { height: 46, alignItems: 'center', justifyContent: 'center' },
});
