import { type BoughtRow, formatMoney, type PriceInput, type PriceResult } from '@hana/core';
import { useState } from 'react';
import { View } from 'react-native';
import { useAct } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { ProductPicture } from '../art/ProductPicture';
import { Line } from '../ui/Line';
import { Pill } from '../ui/Press';
import { OfflineBand, Problem } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { color } from '../ui/theme';
import { useToast } from '../ui/Toast';
import { Title, Txt } from '../ui/Txt';
import { type PriceForm, priceOf, readPrice, UNIT_NAME } from './price';

/** Corrects what a company asks for one of its goods. */
export function PriceSheet({ row, onClose }: { row: BoughtRow; onClose: () => void }) {
  const toast = useToast();
  const online = useOnline();
  const [form, setForm] = useState(() => priceOf(row));
  const [problem, setProblem] = useState<string | null>(null);
  const path = `/api/supplier-items/${row.itemId}/price`;
  const undo = useAct((before: PriceResult) => api.write('POST', `${path}/undo`, before), { done: () => toast.show(`${row.name} 가격 되돌림`) });
  const save = useAct((input: PriceInput) => api.write<PriceResult>('PUT', path, input), {
    quiet: true,
    done: (before) => {
      onClose();
      toast.show(`${row.name} 가격 고침`, () => undo.mutate(before));
    },
  });
  const typed = readPrice(form);
  const each = 'input' in typed ? typed.each : null;
  const change = (part: Partial<PriceForm>) => {
    setForm((now) => ({ ...now, ...part }));
    setProblem(null);
    save.reset();
  };
  return (
    <Sheet label={`${row.name}, 가격 고치기`} onClose={onClose} pad={false}>
      <View style={{ minHeight: 112, paddingTop: 22, paddingLeft: 20, paddingRight: 112, paddingBottom: 14, backgroundColor: color.air, overflow: 'hidden' }}>
        <Title size={25} numberOfLines={2}>{row.name}</Title>
        <Txt size={16} line={1.45} tint={color.soft}>{[row.itemName !== row.name && row.itemName, row.code && `상품코드 ${row.code}`].filter(Boolean).join(', ')}</Txt>
        <View style={{ position: 'absolute', right: 24, bottom: 0 }}><ProductPicture product={{ ...row, id: row.productId ?? row.itemId }} width={72} /></View>
      </View>
      <OfflineBand />
      <Problem>{problem ?? save.error?.message}</Problem>
      <Line label={`${UNIT_NAME[form.unit]} 가격`} labelWidth={132} value={form.price} onChangeText={(price) => change({ price })} inputMode="decimal" maxLength={12} selectTextOnFocus autoFocus />
      {form.unit === 'box' && <Line label="1박스에 몇 개" labelWidth={132} value={form.perBox} onChangeText={(perBox) => change({ perBox })} inputMode="numeric" maxLength={6} selectTextOnFocus />}
      <View style={{ paddingTop: 18, paddingHorizontal: 20, paddingBottom: 22 }}>
        {form.unit === 'box' && <Txt size={28} weight={800} tight={4} style={{ marginBottom: 4 }}>{each === null ? ' ' : `개당 ${formatMoney(each)}`}</Txt>}
        <Txt tint={color.soft} line={1.5} style={{ marginBottom: 16 }}>다음 invoice를 넣으면 가격이 다시 바뀌어요.</Txt>
        <Pill busy={save.isPending} disabled={!online} onPress={() => ('problem' in typed ? setProblem(typed.problem) : save.mutate(typed.input))}>저장</Pill>
      </View>
    </Sheet>
  );
}
