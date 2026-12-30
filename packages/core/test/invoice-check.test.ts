import { expect, test } from 'vitest';
import { type CheckInput, checkInvoice, checkLine, follows, type InvoiceCheck, type KnownItem, PRICE_JUMP, stockCount, suggestQty, toMoney, unread } from '../src';

const m = (text: string) => toMoney(text)!;
const line = (x: Partial<CheckInput> = {}): CheckInput => ({
  kind: 'item', qty: 2, unit: 'box', unitPrice: m('22'), amount: m('44'), size: '20/75G', out: false, unsure: [], answered: [], lbCount: null, ...x,
});
const item = (x: Partial<KnownItem> = {}): KnownItem => ({ perBox: 20, perBoxOk: true, lastUnitPrice: m('22'), supply: false, ...x });

test('2 × 22.00 = 44.00이고 아는 상품이면 물을 것이 없다', () => {
  expect(checkLine(line(), item())).toEqual([]);
});

test('2 × 22.00 = 66.00이면 math, 권하는 수량은 3. 나누어떨어지지 않으면 권하지 않는다', () => {
  expect(checkLine(line({ amount: m('66') }), item())).toEqual(['math']);
  expect(suggestQty(m('22'), m('66'))).toBe(3);
  expect(suggestQty(m('22'), m('60'))).toBeNull();
  expect(suggestQty(0, m('60'))).toBeNull();
});

test('12.35 LB × 3.99 = 49.28은 맞는다 (센트 반올림)', () => {
  expect(checkLine(line({ qty: 12.35, unit: 'lb', unitPrice: m('3.99'), amount: m('49.28'), lbCount: 4 }), item({ lastUnitPrice: m('3.99') }))).toEqual([]);
});

test('숫자가 unsure면 그것 하나만 묻고 math는 묻지 않는다. 코드만 unsure면 어떤 상품인지 묻는다', () => {
  expect(checkLine(line({ qty: null, unsure: ['qty', 'code'] }), null)).toEqual(['unsure']);
  expect(checkLine(line({ unsure: ['code'] }), null)).toEqual(['unknown']);
  expect(checkLine(line({ unsure: ['code'] }), item())).toEqual([]);
});

test('비어 있는 숫자는 unsure라고 적혀 있지 않아도 못 읽은 것이다', () => {
  expect(checkLine(line({ unit: null }), item())).toEqual(['unsure']);
  expect(unread(line({ qty: null, amount: null, unsure: ['code', 'amount'] }))).toEqual(['qty', 'amount']);
  expect(unread(line({ unsure: ['code'] }))).toEqual([]);
});

test('숫자 하나만 못 읽었으면 나머지 둘이 알려준다', () => {
  const x = { qty: 3, unitPrice: m('22'), amount: m('66') };
  expect(follows({ ...x, qty: null }, 'qty')).toBe(3);
  expect(follows({ ...x, unitPrice: null }, 'unitPrice')).toBe(m('22'));
  expect(follows({ ...x, amount: null }, 'amount')).toBe(m('66'));
  expect(follows({ ...x, unitPrice: null, amount: m('100') }, 'unitPrice')).toBe(m('33.3333'));
  expect(follows({ ...x, unitPrice: null, amount: null }, 'unitPrice')).toBeNull();
  expect(follows({ ...x, qty: 0, unitPrice: null }, 'unitPrice')).toBeNull();
  expect(follows({ qty: null, unitPrice: 0, amount: 0 }, 'qty')).toBeNull();
});

test('모르는 상품 → unknown. 박스당 개수는 상품을 정한 다음에 묻는다', () => {
  expect(checkLine(line(), null)).toEqual(['unknown']);
  expect(checkLine(line({ amount: m('66') }), null)).toEqual(['math', 'unknown']);
});

test('박스인데 박스당 개수를 모르면 per_box. 확인한 적 없는 개수가 invoice의 규격과 달라도 per_box', () => {
  expect(checkLine(line(), item({ perBox: null, perBoxOk: false }))).toEqual(['per_box']);
  expect(checkLine(line(), item({ perBoxOk: false }))).toEqual([]);
  expect(checkLine(line({ size: '24/75G' }), item({ perBoxOk: false }))).toEqual(['per_box']);
  expect(checkLine(line({ size: '24/75G' }), item())).toEqual([]);
});

test('낱개 줄은 per_box를 묻지 않는다. LB 줄은 몇 개인지 묻는다', () => {
  expect(checkLine(line({ unit: 'each' }), item({ perBox: null }))).toEqual([]);
  expect(checkLine(line({ unit: 'lb' }), item({ perBox: null }))).toEqual(['lb_count']);
  expect(checkLine(line({ unit: 'lb', lbCount: 0 }), item())).toEqual([]);
});

test('단가 0 → free. 품절 줄은 아무것도 묻지 않는다', () => {
  expect(checkLine(line({ unitPrice: 0, amount: 0 }), item())).toEqual(['free']);
  expect(checkLine(line({ qty: 0, unitPrice: 0, amount: 0, out: true }), null)).toEqual([]);
});

test('수량이나 금액이 음수 → negative', () => {
  expect(checkLine(line({ qty: -2, amount: m('-44') }), item())).toEqual(['negative']);
});

test('같은 단위의 지난번 단가 $20.00: $26.00과 $14.00은 price_jump, $25.99는 아님. 처음이면 묻지 않는다', () => {
  const at = (price: string, last: string | null) => checkLine(line({ qty: 1, unitPrice: m(price), amount: m(price) }), item({ lastUnitPrice: last && m(last) } as Partial<KnownItem>));
  expect([at('26', '20'), at('25.99', '20'), at('14', '20'), at('14.01', '20'), at('26', null)]).toEqual([['price_jump'], [], ['price_jump'], [], []]);
  expect(PRICE_JUMP).toBe(0.3);
});

test('소모품은 per_box, lb_count, price_jump를 묻지 않는다', () => {
  const supply = item({ supply: true, perBox: null, perBoxOk: false, lastUnitPrice: m('5') });
  expect([checkLine(line(), supply), checkLine(line({ unit: 'lb' }), supply)]).toEqual([[], []]);
});

test('이미 답한 것은 다시 묻지 않는다. 배송비 줄은 아무것도 묻지 않는다', () => {
  expect(checkLine(line({ amount: m('66'), answered: ['math'] }), item())).toEqual([]);
  expect(checkLine(line({ amount: m('66'), answered: ['free'] }), item())).toEqual(['math']);
  expect(checkLine(line({ kind: 'charge', qty: null, unit: null, unitPrice: null }), null)).toEqual([]);
});

const invoice = (x: Partial<InvoiceCheck> = {}): InvoiceCheck => ({
  supplierKnown: true, number: 'GT-1', date: '2026-12-22', total: m('44'), pageCount: 1, missingPages: [], lines: [line()], countedOn: [], duplicate: false, answered: [], ...x,
});
const charge = (amount: string) => line({ kind: 'charge', qty: null, unit: null, unitPrice: null, amount: m(amount) });

test('상품 합계 100 + 배송 15 − 할인 5 = 110이면 문제가 없다', () => {
  const lines = [line({ amount: m('60') }), line({ amount: m('40') }), charge('15'), charge('-5')];
  expect(checkInvoice(invoice({ lines, total: m('110') }))).toEqual([]);
  expect(checkInvoice(invoice({ lines, total: m('100') }))).toEqual(['total']);
});

test('총액을 못 읽었으면 total. 못 읽은 줄이 남아 있으면 합계는 아직 따지지 않는다', () => {
  expect(checkInvoice(invoice({ total: null }))).toEqual(['total']);
  expect(checkInvoice(invoice({ lines: [line({ amount: null, unsure: ['amount'] })] }))).toEqual([]);
  // What is out of stock is not paid for, whatever is printed.
  expect(checkInvoice(invoice({ lines: [line(), line({ out: true, amount: m('30') })] }))).toEqual([]);
});

test('거래처, 번호, 날짜를 모르면 각각 묻는다. 이미 넣은 invoice면 duplicate', () => {
  expect(checkInvoice(invoice({ supplierKnown: false, number: null, date: null }))).toEqual(['supplier', 'number', 'date']);
  expect(checkInvoice(invoice({ duplicate: true }))).toEqual(['duplicate']);
});

test('빠진 장이 있으면 pages이고, 그동안 합계는 따지지 않는다', () => {
  expect(checkInvoice(invoice({ missingPages: [2], pageCount: 3, total: null }))).toEqual(['pages']);
  expect(checkInvoice(invoice({ missingPages: [2], pageCount: 3, total: null, answered: ['pages'] }))).toEqual([]);
});

test('invoice 날짜와 같은 날이나 그 뒤에 센 상품이 하나라도 있으면 counted', () => {
  expect(checkInvoice(invoice({ countedOn: [null, '2026-12-21'] }))).toEqual([]);
  expect(checkInvoice(invoice({ countedOn: [null, '2026-12-22'] }))).toEqual(['counted']);
  expect(checkInvoice(invoice({ countedOn: ['2026-12-28'], answered: ['counted'] }))).toEqual([]);
});

test('stockCount: 3박스 × 20 = 60, 낱개 5 = 5, LB는 넣은 개수, 박스당 개수를 모르면 null', () => {
  expect(stockCount({ got: 3, unit: 'box', perBox: 20, lbCount: null })).toBe(60);
  expect(stockCount({ got: 5, unit: 'each', perBox: null, lbCount: null })).toBe(5);
  expect(stockCount({ got: 12.35, unit: 'lb', perBox: null, lbCount: 4 })).toBe(4);
  expect(stockCount({ got: 3, unit: 'box', perBox: null, lbCount: null })).toBeNull();
  expect(stockCount({ got: 12.35, unit: 'lb', perBox: 20, lbCount: null })).toBeNull();
  expect(stockCount({ got: 0, unit: 'box', perBox: null, lbCount: null })).toBe(0);
});
