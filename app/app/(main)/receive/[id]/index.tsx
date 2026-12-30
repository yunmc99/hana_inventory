import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useInvoice } from '../../../../src/api/hooks';
import { DeleteAsk } from '../../../../src/receive/DeleteAsk';
import { Failed } from '../../../../src/receive/Failed';
import { Reading } from '../../../../src/receive/Reading';
import { goBack } from '../../../../src/ui/back';
import { Loaded } from '../../../../src/ui/Loaded';
import { Header, OfflineBand } from '../../../../src/ui/Screen';
import { color } from '../../../../src/ui/theme';

/** One invoice, from the moment it is put in until it is in the stock. */
export default function Invoice() {
  const router = useRouter();
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const invoice = useInvoice(id);
  const v = invoice.data;
  const [deleting, setDeleting] = useState(false);
  const back = { label: '뒤로', go: () => goBack(router, '/receive') };
  const fresh = !v && invoice.isPending && from === 'new';
  return (
    <View style={{ flex: 1, backgroundColor: v?.state === 'checking' ? color.white : color.air }}>
      <Header title={(v?.state === 'checking' && (v.supplier?.name ?? v.supplierName)) || 'invoice'} size={26} back={back} />
      <OfflineBand />
      {fresh || v?.state === 'reading' ? <Reading pages={v?.pages ?? []} /> : <Loaded query={invoice}>{(now) => (now.state === 'failed' ? <Failed invoice={now} onDelete={() => setDeleting(true)} /> : null)}</Loaded>}
      {deleting && <DeleteAsk id={id} onClose={() => setDeleting(false)} />}
    </View>
  );
}
