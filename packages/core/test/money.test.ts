import { expect, test } from 'vitest';
import { eachPrice, formatMoney, lineAmount, toMoney } from '../src';

test('글자를 돈으로', () => {
  expect(toMoney('$1,234.50')).toBe(12345000);
  expect(toMoney('22')).toBe(220000);
  expect(toMoney('-5.00')).toBe(-50000);
  expect(['abc', '', '$', '1.2.3', '12개'].map(toMoney)).toEqual([null, null, null, null, null]);
});

test('돈을 글자로', () => {
  expect(formatMoney(51000)).toBe('$5.10');
  expect(formatMoney(13125)).toBe('$1.3125');
  expect(formatMoney(12345000)).toBe('$1,234.50');
  expect(formatMoney(-50000)).toBe('-$5.00');
  expect(formatMoney(0)).toBe('$0.00');
});

test('줄 금액은 센트로 반올림한다', () => {
  expect(lineAmount(12.35, 39900)).toBe(492800); // 49.2765
  expect(lineAmount(2, 220000)).toBe(440000);
  expect(lineAmount(1.005, 1000000)).toBe(1005000);
});

test('낱개 가격', () => {
  expect(eachPrice(220000, 'box', 20)).toBe(11000);
  expect(eachPrice(220000, 'box', null)).toBeNull();
  expect(eachPrice(39900, 'lb', 10)).toBeNull();
  expect(eachPrice(15000, 'each', null)).toBe(15000);
});
