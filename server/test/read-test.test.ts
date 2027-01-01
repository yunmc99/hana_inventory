import { afterAll, beforeAll, expect, test } from 'vitest';
import { answersOf, type Line, score, tryInvoice } from '../scripts/read-score';
import { invoiceReader } from '../src/invoices/reader';
import { GANA, invoicePdf } from './fixtures/invoice';
import { testApp, type TestApp } from './helpers';
import { shop } from './shop';

let t: TestApp;
const reader = invoiceReader();
beforeAll(async () => {
  t = await testApp();
});
afterAll(() => Promise.all([t.close(), reader.close()]));

const line = (code: string | null, qty: number | null, unitPrice: number | null, amount: number | null, more: Partial<Line> = {}): Line => ({ code, qty, unitPrice, amount, out: false, asks: [], unread: [], ...more });
const A = { file: 'a.pdf', code: 'NS2140', qty: 2, price: 220_000, amount: 440_000 };

test('정답표는 제목 줄이 있어도 읽고, 못 읽는 줄은 몇 째 줄인지 말한다', () => {
  expect(answersOf('파일,상품코드,수량,단가,금액\r\na.pdf,NS2140,2,22.00,"44.00"\n\na.pdf,TF2210,12.35,3.99,49.28\n')).toEqual([A, { file: 'a.pdf', code: 'TF2210', qty: 12.35, price: 39_900, amount: 492_800 }]);
  expect(() => answersOf('a.pdf,NS2140,2,22.00,44.00\na.pdf,NS2140,둘,22.00,44.00')).toThrow('정답표 2째 줄');
});

test('다 맞으면 맞은 줄, 맞아도 물었으면 물어본 줄이다', () => {
  expect(score([line('NS2140', 2, 220_000, 440_000)], [A])).toEqual({ lines: 1, right: 1, unread: 0, other: 0, wrong: [] });
  expect(score([line('ns2140', null, 220_000, 440_000, { asks: ['unsure'], unread: ['qty'] })], [A])).toMatchObject({ right: 0, unread: 1, wrong: [] });
  // The app read it well, and does not know the goods yet.
  expect(score([line('NS2140', 2, 220_000, 440_000, { asks: ['unknown'] })], [A])).toMatchObject({ right: 0, unread: 0, other: 1, wrong: [] });
});

test('숫자가 틀렸는데 그 숫자를 안 물으면 말없이 틀린 줄이다', () => {
  const wrong = { lines: 1, right: 0, unread: 0, other: 0, wrong: ['NS2140'] };
  expect(score([line('NS2140', 3, 220_000, 660_000)], [A])).toEqual(wrong);
  // It asks which goods they are, or about another number: nobody would look at the quantity.
  expect(score([line('NS2140', 3, 220_000, 440_000, { asks: ['unknown'] })], [A])).toEqual(wrong);
  expect(score([line('NS2140', 3, 220_000, null, { asks: ['unsure'], unread: ['amount'] })], [A])).toEqual(wrong);
  expect(score([line('NS2140', 3, 220_000, 440_000, { asks: ['math'] })], [A])).toMatchObject({ unread: 1, wrong: [] });
  expect(score([line('NS2140', 2, 250_000, 500_000, { asks: ['price_jump'] })], [A])).toMatchObject({ unread: 1, wrong: [] });
});

test('빠진 줄, 없는 줄, 말없이 틀린 상품코드도 틀린 줄이다', () => {
  expect(score([], [A])).toMatchObject({ lines: 1, wrong: ['NS2140'] });
  expect(score([line('NS2140', 2, 220_000, 440_000), line('XX1', 1, 10_000, 10_000)], [A])).toMatchObject({ right: 1, wrong: ['XX1'] });
  expect(score([line('NS2149', 2, 220_000, 440_000)], [A])).toMatchObject({ lines: 1, wrong: ['NS2140'] });
  // A code that nobody sells here is asked about.
  expect(score([line('NS2149', 2, 220_000, 440_000, { asks: ['unknown'] })], [A])).toMatchObject({ unread: 1, wrong: [] });
  expect(score([line(null, 2, 220_000, 440_000, { asks: ['unknown'] })], [A])).toMatchObject({ unread: 1, wrong: [] });
});

test('같은 상품코드가 두 줄이면 숫자가 맞는 것끼리 견준다. 품절은 수량을 안 본다', () => {
  const free = { ...A, qty: 1, price: 0, amount: 0 };
  expect(score([line('NS2140', 0, 0, 0, { out: true }), line('NS2140', 2, 220_000, 440_000)], [A, free])).toMatchObject({ lines: 2, right: 2, wrong: [] });
});

test('가게가 아는 상품으로 재고, 데이터베이스에는 아무것도 남기지 않는다', { timeout: 60_000 }, async () => {
  const s = shop(t);
  const chips = await s.add('새우칩', 3);
  await s.sells(chips, '가나상사', 220_000, { code: 'NS2140', size: '20/75G', perBox: 20 });
  await s.sells(chips, '가나상사', 360_000, { code: 'NS2155', size: '40/47G', perBox: 40 });
  await s.sells(chips, '가나상사', 195_000, { code: 'JM0310', size: '16/114G', perBox: 16 });
  const lines = GANA.lines.slice(0, 3);
  const pdf = invoicePdf([{ ...GANA, lines: [...lines, ['ZZ9001', '1', 'CS', 'MYSTERY BOX', '10/1KG', '50.00', '50.00']], charges: [['TOTAL', '221.50']] }]);
  const all = async () => Promise.all(['invoice', 'invoice_page', 'invoice_line', 'file'].map(async (name) => (await t.one<{ n: number }>(`select count(*)::int as n from ${name}`)).n));
  const before = await all();

  const found = await tryInvoice({ db: t.db, reader, now: t.app.now, timeZone: 'America/Denver' }, pdf);

  expect(found).toMatchObject({ pages: 1, supplier: true, number: true, date: true, total: true });
  expect(found.lines.map((l) => [l.code, l.qty, l.unitPrice, l.amount, l.asks])).toEqual([
    ['NS2140', 2, 220_000, 440_000, []],
    ['NS2155', 3, 360_000, 1_080_000, []],
    ['JM0310', 1, 195_000, 195_000, []],
    ['ZZ9001', 1, 500_000, 500_000, ['unknown']],
  ]);
  expect(await all()).toEqual(before);
});
