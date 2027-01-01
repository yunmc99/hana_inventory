import type { KnownSupplier } from '@hana/core';
import { afterAll, expect, test } from 'vitest';
import { invoiceReader } from '../src/invoices/reader';
import { GANA, invoicePdf, invoicePhoto } from './fixtures/invoice';

const reader = invoiceReader();
afterAll(() => reader.close());

const KNOWN: KnownSupplier[] = [
  { id: 'dara', name: '다라유통', codes: ['10203', '10204'], layout: null },
  { id: 'gana', name: '가나상사', codes: GANA.lines.map(([code]) => code!), layout: null },
];
const UNIT = { CS: 'box', EA: 'each', LB: 'lb' } as Record<string, string>;
const expected = GANA.lines.map(([code, qty, unit, , , price, amount]) => [code, qty, UNIT[unit!], price, amount, []]);

test('글자가 든 PDF 한 장이 거래처, 번호, 날짜, 총액, 상품 줄이 된다', { timeout: 60_000 }, async () => {
  const { page, image, width, height } = await reader.pdfPage(invoicePdf([GANA]), 1, KNOWN);
  expect(page).toMatchObject({ supplierId: 'gana', number: 'GT-20418', date: '2026-12-22', pageNo: 1, pageCount: 1, total: '523.75' });
  expect(page.lines.filter((l) => l.kind === 'item').map((l) => [l.code, l.qty, l.unit, l.unitPrice, l.amount, l.unsure])).toEqual(expected);
  expect(page.lines.filter((l) => l.kind === 'charge').map((l) => [l.name, l.amount])).toEqual([['DELIVERY', '15.00']]);
  expect(image.length).toBeGreaterThan(1000);
  expect(height / width).toBeCloseTo(792 / 612, 2);
});

test('기울여 찍은 사진도 같은 줄이 된다', { timeout: 60_000 }, async () => {
  const { page } = await reader.photo(await invoicePhoto({ tilt: 2 }), KNOWN);
  expect(page).toMatchObject({ supplierId: 'gana', number: 'GT-20418', date: '2026-12-22', total: '523.75' });
  expect(page.lines.filter((l) => l.kind === 'item').map((l) => [l.code, l.qty, l.unit, l.unitPrice, l.amount, l.unsure])).toEqual(expected);
});
