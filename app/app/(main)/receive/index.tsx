import type { InvoiceRow } from '@hana/core';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useInvoices } from '../../../src/api/hooks';
import { useOnline } from '../../../src/api/session';
import { PdfPaper, PhonePaper } from '../../../src/receive/drawings';
import { useOpenNew, usePdf } from '../../../src/receive/usePdf';
import { goBack } from '../../../src/ui/back';
import { dayText } from '../../../src/ui/date';
import { GoLine } from '../../../src/ui/GoLine';
import { Icon, type IconName } from '../../../src/ui/Icon';
import { Press } from '../../../src/ui/Press';
import { Header, OfflineBand, Problem } from '../../../src/ui/Screen';
import { Shade } from '../../../src/ui/Shade';
import { color } from '../../../src/ui/theme';
import { Title, Txt } from '../../../src/ui/Txt';

const NOTE = { reading: () => '읽고 있어요', failed: () => '못 읽었어요', checking: (v: InvoiceRow) => (v.left ? `${v.left}개 남음` : '다 확인함') };

/** An invoice that is not in the stock yet, so nobody forgets it. */
function Unfinished({ invoice: v }: { invoice: InvoiceRow }) {
  const router = useRouter();
  const name = v.supplier ?? (v.pages > 1 ? `invoice ${v.pages}장` : 'invoice');
  const note = `${dayText(v.createdAt)} 넣음, ${NOTE[v.state as keyof typeof NOTE](v)}`;
  const failed = v.state === 'failed';
  return (
    <Press accessibilityLabel={`${name}, ${note}, ${failed ? '보기' : '이어서 하기'}`} onPress={() => router.push(`/receive/${v.id}`)} style={styles.open}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt size={19} weight={700} line={1.3} numberOfLines={1}>{name}</Txt>
        <Txt size={16} tint={failed ? color.warn : color.soft}>{note}</Txt>
      </View>
      <Txt weight={700} style={{ textDecorationLine: 'underline' }}>{failed ? '보기' : '이어서 하기'}</Txt>
      <Icon name="next" size={24} tint={color.muted} />
    </Press>
  );
}

function Way({ name, note, best, icon, busy, disabled, onPress, children }: { name: string; note: string; best?: boolean; icon: IconName; busy?: boolean; disabled?: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Press accessibilityLabel={name} accessibilityState={{ busy: !!busy, disabled: !!disabled }} disabled={disabled} onPress={onPress} style={styles.way}>
      <View style={styles.stage}>
        <Shade height={20} />
        {children}
      </View>
      <View style={styles.words}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Txt size={27} weight={800} line={1.3}>{name}</Txt>
            {best && <View style={styles.best}><Txt size={16} weight={700}>추천</Txt></View>}
          </View>
          <Txt line={1.45} tint={color.soft}>{note}</Txt>
        </View>
        <View style={[styles.round, disabled && !busy && { backgroundColor: color.off }]}>{busy ? <ActivityIndicator color={color.white} /> : <Icon name={icon} size={30} tint={color.white} />}</View>
      </View>
    </Press>
  );
}

export default function PutIn() {
  const router = useRouter();
  const online = useOnline();
  const invoices = useInvoices().data ?? [];
  const past = invoices.filter((v) => v.state === 'done');
  const later = past.reduce((n, v) => n + v.left, 0);
  const pdf = usePdf(useOpenNew('push'));
  const off = !online || pdf.busy;
  return (
    <View style={{ flex: 1, backgroundColor: color.air }}>
      <Header title="invoice 넣기" back={{ label: '뒤로', go: () => goBack(router, '/') }} />
      <OfflineBand />
      <Problem>{pdf.problem}</Problem>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
        {invoices.filter((v) => v.state !== 'done').map((v) => <Unfinished key={v.id} invoice={v} />)}
        <View style={{ flexGrow: 1, gap: 6, paddingTop: 6 }}>
          <Way name="PDF 올리기" best note={pdf.busy ? '올리고 있어요.' : '받은 파일을 골라요. 가장 정확해요.'} icon="up" busy={pdf.busy} disabled={off} onPress={pdf.pick}><PdfPaper /></Way>
          <Way name="사진 찍기" note="종이 invoice만 있을 때 써요." icon="camera" disabled={off} onPress={() => router.push('/receive/camera')}><PhonePaper /></Way>
        </View>
        {past.length > 0 && <GoLine name="지난 입고" value={later ? `나중에 정할 것 ${later}개` : ''} onPress={() => router.push('/receive/past')} />}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  open: { minHeight: 66, paddingVertical: 8, paddingLeft: 20, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: color.line, backgroundColor: color.white },
  way: { flexGrow: 1, flexShrink: 0, backgroundColor: color.white },
  stage: { flexGrow: 1, flexBasis: 150, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden', backgroundColor: color.air },
  words: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 15, paddingBottom: 17, paddingLeft: 20, paddingRight: 18 },
  best: { paddingVertical: 2, paddingHorizontal: 11, borderRadius: 13, backgroundColor: color.yellow },
  round: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: color.ink },
});
