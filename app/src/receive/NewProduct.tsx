import { countText, eachPrice, formatMoney, type InvoiceView, type LineView, parseCount, parsePerBox, pieceSize, stockCount } from '@hana/core';
import { useState } from 'react';
import { View } from 'react-native';
import { sameId } from '../api/sameId';
import { api } from '../api/session';
import { Alike } from '../product/Alike';
import { ProductForm } from '../product/ProductForm';
import { Sheet } from '../ui/Sheet';
import { Txt } from '../ui/Txt';
import { BindSheet } from './BindSheet';
import { CutOuts } from './Paper';

/** A product nobody has seen before, filled in from its line on the invoice. */
export function NewProduct({ invoice, line, back }: { invoice: InvoiceView; line: LineView; back: () => void }) {
  const [idOf] = useState(() => sameId());
  /** Looking for a product that is there already, under the name typed so far. */
  const [looking, setLooking] = useState<string | null>(null);
  const size = line.size ?? '';
  const url = `/api/invoices/${invoice.id}`;
  const send = async (create: object) => {
    await api.write('POST', `${url}/lines/${line.id}`, { create }, idOf(create));
    const now = await api.get<InvoiceView>(url).catch(() => null);
    return now?.lines.find((l) => l.id === line.id)?.product?.id ?? null;
  };
  return (
    <>
      <ProductForm
        title="새 상품 추가"
        back={{ label: '뒤로', go: back }}
        initial={{ name: line.name, size: pieceSize(size), perBox: parsePerBox(size) }}
        barcode={line.barcode ?? undefined}
        hint={line.name}
        make={{
          send,
          words: ({ perBox }) => {
            const { qty, unit, lbCount } = line;
            const n = qty && unit ? stockCount({ got: line.got ?? qty, unit, perBox: parseCount(perBox), lbCount }) : null;
            return n && n > 0 ? `추가하고 ${countText(n)}개 넣기` : '추가하기';
          },
        }}
        onSaved={back}
        above={({ name, size: typed, perBox }) => {
          const each = line.unitPrice && line.unit ? eachPrice(line.unitPrice, line.unit, parseCount(perBox)) : null;
          return (
            <View>
              <View style={{ paddingTop: 14, paddingHorizontal: 20, paddingBottom: 6, gap: 8 }}>
                <CutOuts invoice={invoice} line={line} />
                {each !== null && <Txt size={18} weight={700}>{`개당 ${formatMoney(each)}에 샀어요`}</Txt>}
              </View>
              <Alike name={name} size={typed} onPress={() => setLooking(name.trim())} />
            </View>
          );
        }}
      />
      {looking !== null && (
        <Sheet label="어느 상품이에요?" onClose={() => setLooking(null)} pad={false}>
          <BindSheet invoice={invoice} line={line} start={looking} onDone={() => (setLooking(null), back())} onClose={() => setLooking(null)} />
        </Sheet>
      )}
    </>
  );
}
