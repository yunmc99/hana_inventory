import { expect, test } from 'vitest';
import { type Money, type PriceUnit, rankOffers, type SupplierItemRow, sumUp, toMoney, unitCost } from '../src';

const item = (id: string, price: string | null, more: Partial<SupplierItemRow> & { unit?: PriceUnit; date?: string } = {}): SupplierItemRow => {
  const { unit = 'each', date = '2026-12-01', ...rest } = more;
  const money = price === null ? null : (toMoney(price) as Money);
  return {
    id,
    supplierId: id,
    supplier: id,
    code: null,
    name: id,
    size: '',
    perBox: 20,
    stopped: false,
    last: money === null ? null : { unit, unitPrice: money, eachPrice: unit === 'each' ? money : null, date },
    ...rest,
  };
};
const ranked = (...items: SupplierItemRow[]) => rankOffers(items).map((o) => (o.best ? `${o.item.id}*` : o.item.id));

test('$1.10, $1.05, 가격 모름, LB → 1.05가 best이고 모름과 LB는 뒤', () => {
  expect(ranked(item('lb', '0.50', { unit: 'lb' }), item('모름', null), item('1.10', '1.10'), item('1.05', '1.05'))).toEqual(['1.05*', '1.10', 'lb', '모름']);
});

test('거래 중지된 거래처는 빠진다', () => {
  expect(ranked(item('a', '1.10'), item('b', '1.05', { stopped: true }), item('c', '1.20'))).toEqual(['a*', 'c']);
});

test('견줄 가격이 하나뿐이면 최저라고 하지 않는다', () => {
  expect(ranked(item('모름', null), item('a', '1.10'))).toEqual(['a', '모름']);
});

test('가격이 같으면 최근에 산 곳이 먼저', () => {
  expect(ranked(item('old', '1.10', { date: '2026-01-01' }), item('new', '1.10', { date: '2026-12-01' }))).toEqual(['new*', 'old']);
});

test('unitCost: 박스 가격과 낱개 가격을 박스당 개수로 오간다', () => {
  const box = item('a', null, { last: { unit: 'box', unitPrice: 200_000, eachPrice: 10_000, date: null } });
  expect([unitCost(box, 'box'), unitCost(box, 'each')]).toEqual([200_000, 10_000]);
  const each = item('b', '1.10');
  expect([unitCost(each, 'box'), unitCost(each, 'each')]).toEqual([220_000, 11_000]);
  expect(unitCost({ ...each, perBox: null }, 'box')).toBeNull();
  expect(unitCost(item('lb', '2.00', { unit: 'lb' }), 'box')).toBeNull();
  expect(unitCost(item('모름', null), 'box')).toBeNull();
});

const line = (cost: number | null, qty: number) => ({ cost, qty });

test('발주서 금액은 아는 가격만 더하고, 모르는 줄 수와 최소 주문까지 모자란 금액을 알려준다', () => {
  expect(sumUp([line(220_000, 2), line(null, 3), line(9_500, 1)], 600_000)).toEqual({ total: 449_500, unknownPrices: 1, short: 150_500 });
  expect(sumUp([line(600_000, 1)], 600_000).short).toBeNull();
  expect(sumUp([line(600_000, 0)], null)).toEqual({ total: 0, unknownPrices: 0, short: null });
});
