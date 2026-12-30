import { expect, test } from 'vitest';
import { boxText, countText, likelyPerBox, parseCount, parsePerBox, pieceSize, sameSize, sizeKey } from '../src';

test('낱개로 파는 크기는 박스에 하나다. 말이 안 되는 개수는 못 읽은 것이다', () => {
  expect(['15 LB', '14KG', '6.6lb bulk', '15.00 #', '1/40#', '6/75G', 'BAG', ''].map(likelyPerBox)).toEqual([1, 1, 1, 1, 1, 6, null, null]);
  expect(['10502/8', '12/ 4/150g'].map(parsePerBox)).toEqual([null, 12]);
});

test('규격에서 1박스 개수를 찾는다', () => {
  expect(['6/75G', '1/6/75G', '12.5oz/12', '4/4/120G', '8X400 G', '10/7.8 OZ', '75g'].map(parsePerBox)).toEqual([6, 6, 12, 4, 8, 10, null]);
  expect(['4X10X3.52 OZ', '10/240g(8.46oz)', '10/(140G*3)', '5gr/20pk/4', '1/40#', '15.00 #', '1/LB', ''].map(parsePerBox)).toEqual([
    4, 10, 10, 4, 1, null, null, null,
  ]);
});

test('낱개 하나의 양', () => {
  expect(sizeKey('4/4/120G')).toBe('120g');
  expect(sizeKey('4/4/120g')).toBe('120g');
  expect(sizeKey('12/2.2LB(1KG)')).toBe('2.2lb');
  expect(sizeKey('6/2.5Kg')).toBe('2500g');
  expect(sizeKey('16/1.1l')).toBe('1100ml');
  expect(sizeKey('1/40#')).toBe('40lb');
  expect(sizeKey('12.5oz/12')).toBe('12.5oz');
  expect(sizeKey('6 PC')).toBeNull();
});

test('단위가 달라도 양이 비슷하면 같은 규격, 모르면 다르다고 하지 않는다', () => {
  expect(sameSize('6/2.64 oz', '1/6/75G')).toBe(true);
  expect(sameSize('4/4/120G', '8X400 G')).toBe(false);
  expect(sameSize('4/4/120G', '')).toBe(true);
  expect(sameSize('20/500ml', '20/16.9floz')).toBe(true);
});

test('개수 칸: 쉼표는 받고, 빈 칸, 소수, 음수, 너무 큰 수, 글자는 안 받는다', () => {
  expect(['1,240', '0', '', '12.5', '-3', '1000000', 'abc'].map(parseCount)).toEqual([1240, 0, null, null, null, null, null]);
  expect(parseCount(' 999,999 ')).toBe(999999);
});

test('개수를 쉼표와 박스로 보여준다', () => {
  expect(countText(1240)).toBe('1,240');
  expect(boxText(1240, 56)).toBe('22박스 8개');
  expect(boxText(112, 56)).toBe('2박스');
  expect(boxText(56000, 10)).toBe('5,600박스');
  expect(boxText(5, 20)).toBe('5개');
  expect(boxText(5, null)).toBe('5개');
  expect(boxText(5, 1)).toBe('5개');
  expect(boxText(0, 20)).toBe('0개');
});

test('상품에 붙는 규격은 한 개의 크기만 남긴다', () => {
  const cases: [string, string][] = [
    ['20/72G', '72g'],
    ['8/4/4.37oZ', '4.37oz x 4'],
    ['4X5X4.23 OZ', '4.23oz x 5'],
    ['10/(140G*3)', '140g x 3'],
    ['1/10/100G', '100g'],
    ['1/6/75G', '75g'],
    ['15/300g(10.58oz)', '300g'],
    ['14/3.6oz (2 IN CS)', '3.6oz'],
    ['12.7oz/12', '12.7oz'],
    ['15.00 #', '15lb'],
    ['6/67.60 FZ', '67.6fl oz'],
    ['12/500 ML', '500ml'],
    ['6/2 L', '2L'],
    ['12/300GR', '300g'],
    ['20/12 PC', '12개입'],
    ['4/4/', '4개입'],
    ['1/LB', '1/LB'],
    ['75g', '75g'],
    ['10/1.5KG(3.3#', '1.5kg'],
    ['6/75GRS', '75g'],
    ['4/6/235ML.', '235ml x 6'],
    ['8/40LBS', '40lb'],
    ['', ''],
  ];
  for (const [from, to] of cases) expect(pieceSize(from), from).toBe(to);
});
