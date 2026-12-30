import type { OrderResult, OrderUnit, ProductDetail } from '@hana/core';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useAct, useSuppliers } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { Loaded } from '../ui/Loaded';
import { Pill } from '../ui/Press';
import { OfflineBand, Problem } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';
import { Radio } from './Pick';
import { Stepper } from './Stepper';

type Props = { product: ProductDetail; supplierId?: string; qty: number; unit: OrderUnit; onDone: (supplier: string) => void; onClose: () => void };

/** Notes down what was ordered on the phone, from any company. */
export function PhoneSheet({ product, supplierId, qty: first, unit, onDone, onClose }: Props) {
  const online = useOnline();
  const suppliers = useSuppliers();
  const [chosen, setChosen] = useState(supplierId);
  const [qty, setQty] = useState(first);
  const [problem, setProblem] = useState<string | null>(null);
  const sells = new Set(product.items.map((i) => i.supplierId));
  const all = (suppliers.data ?? []).filter((s) => !s.stopped).sort((a, b) => Number(sells.has(b.id)) - Number(sells.has(a.id)));
  const save = useAct((id: string) => api.write<OrderResult>('POST', '/api/orders', { via: 'phone', supplierId: id, lines: [{ productId: product.id, qty, unit }] }), {
    quiet: true,
    done: (_, id) => onDone(all.find((s) => s.id === id)?.name ?? ''),
  });
  return (
    <Sheet label="전화로 시킴" onClose={onClose} pad={false}>
      <View style={{ paddingTop: 22, paddingHorizontal: 20, paddingBottom: 12 }}>
        <Title size={25}>어디에 시켰나요?</Title>
        <Txt size={18} tint={color.soft}>{product.name}, 오는 중에 적어 둘게요.</Txt>
      </View>
      <OfflineBand />
      <Problem>{problem ?? save.error?.message}</Problem>
      <ScrollView role="radiogroup" aria-label="거래처" style={{ flexShrink: 1 }}>
        <Loaded query={suppliers}>
          {() => all.map((s) => <Radio key={s.id} name={s.name} on={s.id === chosen} onPress={() => (setChosen(s.id), setProblem(null), save.reset())} />)}
        </Loaded>
      </ScrollView>
      <View style={{ paddingTop: 14, paddingHorizontal: 20, paddingBottom: 22, gap: 14, borderTopWidth: 1, borderTopColor: color.line }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Txt size={19} weight={700}>수량</Txt>
          <Stepper name="" qty={qty} unit={unit} min={1} stored={false} onChange={setQty} />
        </View>
        <Pill busy={save.isPending} disabled={!online} onPress={() => (chosen ? save.mutate(chosen) : setProblem('어디에 시켰는지 골라 주세요.'))}>오는 중에 넣기</Pill>
      </View>
    </Sheet>
  );
}
