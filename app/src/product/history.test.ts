import type { HistoryRow, LineState } from '@hana/core';
import { orderText, wasBought } from './history';

const row = (state: LineState | null, left = 0): HistoryRow => ({
  date: '2026-12-29',
  supplier: '가나상사',
  qtyText: '2박스',
  eachPrice: null,
  kind: state ? 'order' : 'invoice',
  order: state && { lineId: 'l', state, left, unit: 'box', perBox: 20, countedAt: null },
  refId: null,
});

test('아직 안 온 발주는 산 것이 아니고, 얼마나 남았는지 말한다', () => {
  expect([row('open', 1), row('closed', 2), row('out', 2)].map(orderText)).toEqual(['1박스 오는 중', '2박스 안 옴', '품절이었음']);
  expect([row('open', 2), row('closed', 2), row('out', 2)].some(wasBought)).toBe(false);
});

test('받은 발주와 invoice는 산 것이다', () => {
  expect([row('done'), row(null)].map(orderText)).toEqual([null, null]);
  expect([row('done'), row(null)].every(wasBought)).toBe(true);
});
