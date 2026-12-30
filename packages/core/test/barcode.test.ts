import { expect, test } from 'vitest';
import { barcodeKey, eachBarcode } from '../src';

test('같은 물건이면 어떻게 읽혀도 key가 같다', () => {
  for (const raw of ['036000291452', '0036000291452', '36000291452', ' 0360-0029-1452 ']) {
    expect(barcodeKey(raw)).toBe('00036000291452');
  }
});

test('짧은 UPC-E는 원래 12자리로 풀어서 본다', () => {
  expect(barcodeKey('04252614')).toBe('00042100005264');
  expect(barcodeKey('042100005264')).toBe('00042100005264');
});

test('0으로 시작하고 두 가지로 다 맞는 8자리는 UPC-E로 본다', () => {
  // 01234565 passes as GTIN-8 and as UPC-E for 0 12345 00006 5.
  expect(barcodeKey('01234565')).toBe('00012345000065');
  expect(barcodeKey('96385074')).toBe('00000096385074');
});

test('검사 숫자가 맞는 13자리와 틀린 13자리', () => {
  expect(barcodeKey('8801043032100')).toBe('08801043032100');
  expect(barcodeKey('8801043032101')).toBe('raw:8801043032101');
});

test('바코드 규격이 아닌 것은 원문 그대로', () => {
  expect(barcodeKey(' AB-12 ')).toBe('raw:AB-12');
  expect(barcodeKey('12345')).toBe('raw:12345');
  expect(barcodeKey('000000000000')).toBe('raw:000000000000');
});

test('박스 바코드를 낱개 바코드로', () => {
  expect(eachBarcode('10036000291459')).toBe('00036000291452');
  expect(eachBarcode('00036000291452')).toBeNull();
  expect(eachBarcode('90036000291453')).toBeNull();
  expect(eachBarcode('raw:12345')).toBeNull();
});
