import { expect, test } from 'vitest';
import { printedDate } from '../src/invoice-head';
import { foldCode, printedCount, printedMoney, printedSize, printedUnit } from '../src/invoice-numbers';

test('인쇄된 돈: 점이 쌍점이나 쉼표로 읽혀도 알고, 빼기와 괄호는 음수, 점이 없으면 돈이 아니다', () => {
  expect(['$1,234.50', '22:80', '22,80', '1.3125', '38.40°', '(36.00)', '36.00-', '-4.5', '3600', '12/22', '4.23OZ', '1,234'].map(printedMoney)).toEqual([
    '1234.50', '22.80', '22.80', '1.3125', '38.40', '-36.00', '-36.00', null, null, null, null, null,
  ]);
});

test('수량과 단위', () => {
  expect(['3', '10.00', '12.35', '5CS', '-1', '20/75G', 'A3'].map((t) => printedCount(t)?.text ?? null)).toEqual(['3', '10', '12.35', '5', '-1', null, null]);
  expect(['CS', 'Case', 'Ea', 'PC', 'LB', '#', 'BAG', 'KOREA', '12'].map(printedUnit)).toEqual(['box', 'box', 'each', 'each', 'lb', 'lb', 'each', null, null]);
});

test('규격: 이름에 붙어 있어도 찾고, 잘못 읽은 lb와 oz를 고친다', () => {
  const size = (t: string) => printedSize(t)?.size ?? null;
  expect(size('TUNA-CAN.12/ 4/150g')).toBe('12/ 4/150g');
  expect(['SESAME OIL 12/320ml', 'MAYO12/3.3Z', '8X5X4.9OZ', '4/4/4.5 oz(127g)', 'KIMCHI 10/2.331b', 'RADISH 10/2.2 Ib(1kg)', 'TUNA 12/4/4.76oz.', 'WRAPPER 12/10Z', 'PRETZ 12/10/1.09 0Z', '13.702/8', '75G', 'GOMA 9P', 'NOODLE'].map(size)).toEqual([
    '12/320ml', '12/3.3Z', '8X5X4.9OZ', '4/4/4.5 oz', '10/2.33lb', '10/2.2lb', '12/4/4.76oz', '12/10Z', '12/10/1.09 oz', '13.7oz/8', '75G', '9P', null,
  ]);
});

test('날짜는 월이 먼저다. 없는 날짜는 날짜가 아니다', () => {
  expect(['12/22/2026', '9/5/26', '12-22-2026', '22-Dec-26', 'Dec 22, 2026', '2026-12-22', '12/22/202615:15:05', '13/40/2026', '1/6'].map(printedDate)).toEqual([
    '2026-12-22', '2026-09-05', '2026-12-22', '2026-12-22', '2026-12-22', '2026-12-22', '2026-12-22', null, null,
  ]);
});

test('사진에서 똑같이 보이는 글자는 같은 글자로 본다', () => {
  expect(foldCode('ns214O')).toBe(foldCode('N5214Q'));
  expect(foldCode('AB-1234G')).not.toBe(foldCode('AB1234'));
});
