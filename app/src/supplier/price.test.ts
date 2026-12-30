import type { BoughtRow } from '@hana/core';
import { priceOf, readPrice } from './price';

const row = (perBox: number | null, last: BoughtRow['last']) => ({ perBox, last });

test('지난 가격은 1박스 가격으로 보여준다', () => {
  expect(priceOf(row(72, { unit: 'each', unitPrice: 6_000, eachPrice: 6_000, date: null }))).toEqual({ unit: 'box', price: '43.20', perBox: '72' });
  expect(priceOf(row(20, { unit: 'box', unitPrice: 220_000, eachPrice: 11_000, date: null }))).toEqual({ unit: 'box', price: '22.00', perBox: '20' });
  expect(priceOf(row(null, { unit: 'each', unitPrice: 6_000, eachPrice: 6_000, date: null }))).toEqual({ unit: 'box', price: '', perBox: '' });
  expect(priceOf(row(null, null))).toEqual({ unit: 'box', price: '', perBox: '' });
  expect(priceOf(row(null, { unit: 'lb', unitPrice: 45_000, eachPrice: null, date: null }))).toEqual({ unit: 'lb', price: '4.50', perBox: '' });
});

test('1박스 가격과 개수로 개당 가격을 계산한다. 빠진 것은 말한다', () => {
  expect(readPrice({ unit: 'box', price: '36', perBox: '24' })).toEqual({ input: { unit: 'box', price: 360_000, perBox: 24 }, each: 15_000 });
  expect(readPrice({ unit: 'lb', price: '4.5', perBox: '' })).toEqual({ input: { unit: 'lb', price: 45_000, perBox: null }, each: null });
  expect(readPrice({ unit: 'box', price: '0', perBox: '24' })).toEqual({ problem: '1박스 가격을 적어 주세요.' });
  expect(readPrice({ unit: 'lb', price: '', perBox: '' })).toEqual({ problem: '1파운드 가격을 적어 주세요.' });
  expect(readPrice({ unit: 'box', price: '36', perBox: '' })).toEqual({ problem: '1박스에 몇 개인지 적어 주세요.' });
});
