import { type KnownSupplier, lineAmount, type ReadLine, type ReadPage, toMoney } from '@hana/core';
import type { InvoicePage, InvoiceReader } from '../src/invoices/reader';

/** Answers with the pages it was told, in the order they are asked for. */
export function fakeReader() {
  const pages: (ReadPage | Error)[] = [];
  const asked: { bytes: string; page: number | null; suppliers: KnownSupplier[] }[] = [];
  let open = Promise.resolve();
  const read = async (bytes: Buffer, page: number | null, suppliers: KnownSupplier[]): Promise<InvoicePage> => {
    asked.push({ bytes: bytes.toString(), page, suppliers });
    await open;
    const next = pages.shift() ?? new Error('Nobody said what is on this page.');
    if (next instanceof Error) throw next;
    return { page: next, image: Buffer.from(`page of ${bytes}`), width: 850, height: 1100 };
  };
  return {
    /** How many pages it takes at the same time. */
    atOnce: 1,
    asked,
    will: (...next: (ReadPage | Error)[]) => void pages.push(...next),
    /** Every page waits until the answer is called. */
    hold: () => {
      let release = () => {};
      open = new Promise((resolve) => (release = resolve));
      return release;
    },
    photo: (photo: Buffer, suppliers: KnownSupplier[]) => read(photo, null, suppliers),
    pdfPage: (pdf: Buffer, page: number, suppliers: KnownSupplier[]) => read(pdf, page, suppliers),
    close: async () => {},
  } satisfies InvoiceReader & Record<string, unknown>;
}

const dollars = (money: number) => (money / 10_000).toFixed(2);

export const item = (code: string | null, name: string, qty: number, unitPrice: string, more: Partial<ReadLine> = {}): ReadLine => ({
  page: 1,
  kind: 'item',
  code,
  name,
  size: '20/75G',
  barcode: null,
  qty: `${qty}`,
  unit: 'box',
  unitPrice,
  amount: dollars(lineAmount(qty, toMoney(unitPrice)!)),
  out: false,
  unsure: [],
  area: { x: 0.1, y: 0.3, w: 0.8, h: 0.02 },
  ...more,
});

export const charge = (name: string, amount: string): ReadLine => ({ ...item(null, name, 1, amount), kind: 'charge', size: null, qty: null, unit: null, unitPrice: null, amount });

/** A page of 가나상사. The total is what the lines add up to, unless the page says something else. */
export function page(lines: ReadLine[], more: Partial<ReadPage> = {}): ReadPage {
  const sum = lines.reduce((all, l) => all + (l.out ? 0 : (toMoney(l.amount ?? '') ?? 0)), 0);
  return { supplierId: null, supplier: '가나상사', number: 'GT-1', date: '2026-12-22', pageNo: null, pageCount: null, total: dollars(sum), layout: { n: 2, price: 0, amount: 1 }, lines, ...more };
}
