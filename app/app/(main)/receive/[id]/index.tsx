import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useInvoice } from '../../../../src/api/hooks';
import { Check } from '../../../../src/receive/Check';
import { DeleteAsk } from '../../../../src/receive/DeleteAsk';
import { Done } from '../../../../src/receive/Done';
import { Failed } from '../../../../src/receive/Failed';
import { Reading } from '../../../../src/receive/Reading';
import { totalOf } from '../../../../src/receive/rows';
import { goBack } from '../../../../src/ui/back';
import { dayText } from '../../../../src/ui/date';
import { Loaded } from '../../../../src/ui/Loaded';
import { Header, MenuButton, OfflineBand } from '../../../../src/ui/Screen';
import { color } from '../../../../src/ui/theme';
import { Txt } from '../../../../src/ui/Txt';

/** One invoice, from the moment it is put in until it is in the stock. */
export default function Invoice() {
  const router = useRouter();
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const invoice = useInvoice(id);
  const v = invoice.data;
  const [deleting, setDeleting] = useState(false);
  const back = () => goBack(router, '/receive');
  if (v?.state === 'done') return <Done invoice={v} readAt={invoice.dataUpdatedAt} back={back} />;
  const fresh = !v && invoice.isPending && from === 'new';
  const checking = v?.state === 'checking' ? v : null;
  const total = checking && totalOf(checking);
  return (
    <View style={{ flex: 1, backgroundColor: checking ? color.white : color.air }}>
      <Header
        title={(checking && (checking.supplier?.name ?? checking.supplierName)) || 'invoice'}
        size={26}
        note={checking ? `${dayText(checking.date)}, ${checking.lines.length}줄` : undefined}
        back={{ label: '뒤로', go: back }}
        right={
          total ? (
            <>
              <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
                <Txt size={21} weight={800} line={1.25}>{total.sum}</Txt>
                <Txt size={16} weight={600} line={1.3} tint={total.low ? color.low : color.soft}>{total.note}</Txt>
              </View>
              <MenuButton />
            </>
          ) : undefined
        }
      />
      <OfflineBand />
      {fresh || v?.state === 'reading' ? (
        <Reading pages={v?.pages ?? []} onDelete={() => setDeleting(true)} />
      ) : (
        <Loaded query={invoice}>{(now) => (now.state === 'failed' ? <Failed invoice={now} onDelete={() => setDeleting(true)} /> : <Check key={now.id} invoice={now} readAt={invoice.dataUpdatedAt} onDelete={() => setDeleting(true)} />)}</Loaded>
      )}
      {deleting && <DeleteAsk id={id} onClose={() => setDeleting(false)} />}
    </View>
  );
}
