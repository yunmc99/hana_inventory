import { expect, test } from 'vitest';
import { type AlikeLine, type AlikeProduct, rankAlike, toMoney } from '../src';

const line = (x: Partial<AlikeLine> = {}): AlikeLine => ({ code: 'NS2140', name: 'SHRIMP CHIPS SPICY', size: '20/75G', barcode: null, eachPrice: toMoney('1.10'), codesOnPaper: ['NS2140'], ...x });
const product = (id: string, name: string, x: Partial<AlikeProduct> = {}): AlikeProduct => ({ id, names: [name], size: '75g', barcodes: [], codes: [], eachPrices: [], perBox: [], ordered: false, ...x });
const first = (l: AlikeLine, all: AlikeProduct[]) => rankAlike(l, all)[0];
const ids = (l: AlikeLine, all: AlikeProduct[]) => rankAlike(l, all).map((p) => p.id);

test('바코드가 같으면 이름이 달라도 맨 앞이다', () => {
  const all = [product('a', 'SHRIMP CHIPS SPICY'), product('b', '새우칩 매운맛', { barcodes: ['00880123456789'] })];
  expect(first(line({ barcode: '00880123456789' }), all)).toMatchObject({ id: 'b', why: 'barcode' });
});

test('invoice에 박스 바코드가 적혀 있어도 낱개 바코드의 상품을 찾는다', () => {
  expect(first(line({ barcode: '10036000291459' }), [product('a', '콘플레이크', { barcodes: ['00036000291452'] })])).toMatchObject({ id: 'a', why: 'barcode' });
  // Numbers that are no barcode have nothing in common with each other.
  expect(rankAlike(line({ barcode: 'raw:1234567890123' }), [product('a', '콘플레이크', { barcodes: ['raw:9234567890129'] })])).toEqual([]);
});

test('같은 거래처의 코드가 한 글자만 다르고 이름이 비슷하면 그 상품이다', () => {
  const all = [product('other', 'SHRIMP CHIPS SPICY'), product('same', 'SHRIMP CHIP SPICY', { codes: ['NS214O'] })];
  expect(first(line({ code: 'NS2140', codesOnPaper: ['NS2140'] }), all)).toMatchObject({ id: 'same', why: 'code' });
  expect(first(line({ code: 'NS2740', codesOnPaper: ['NS2740'] }), all)).toMatchObject({ id: 'same', why: 'code' });
});

test('코드가 한 글자만 달라도 이름이 다르면 다른 상품이다', () => {
  expect(rankAlike(line(), [product('a', 'BARLEY TEA', { codes: ['NS2141'] })])).toEqual([]);
});

test('다른 거래처가 이름을 조금 다르게 써도 찾는다. 회사 이름과 규격은 빼고 본다', () => {
  const all = [product('a', 'CHOCO STICK ORIGINAL', { size: '47g' }), product('b', 'NONGSHIM)SHRIMP CHIPS(SPICY) 20/75g'), product('c', '새우칩')];
  expect(first(line(), all)).toMatchObject({ id: 'b', why: 'name', sizeDiffers: false });
});

test('이름이 여러 개면 가장 비슷한 이름으로 본다', () => {
  expect(first(line(), [product('a', '새우칩 매운맛', { names: ['새우칩 매운맛', 'SPICY SHRIMP CHIPS'] })])?.id).toBe('a');
});

test('규격이 다르면 뒤로 가고 다르다고 알려준다', () => {
  const all = [product('big', 'SHRIMP CHIPS SPICY', { size: '400g' }), product('small', 'SHRIMP CHIP (SPICY)')];
  expect(rankAlike(line(), all).map((p) => [p.id, p.sizeDiffers])).toEqual([['small', false], ['big', true]]);
});

test('같은 invoice에 자기 코드로 따로 적힌 상품은 아니다', () => {
  const plain = product('plain', 'SHRIMP CHIPS', { codes: ['NS2100'] });
  expect(ids(line(), [plain])).toEqual(['plain']);
  expect(ids(line({ codesOnPaper: ['NS2140', 'NS2100'] }), [plain])).toEqual([]);
});

test('똑같이 비슷하면 발주한 상품, 그다음은 값이 가까운 상품이 먼저다', () => {
  const far = product('far', 'SHRIMP CHIPS SPICY', { eachPrices: [toMoney('5.00')!] });
  const close = product('close', 'SHRIMP CHIPS SPICY', { eachPrices: [toMoney('1.05')!] });
  const ordered = product('ordered', 'SHRIMP CHIPS SPICY', { ordered: true });
  expect(ids(line(), [far, close, ordered])).toEqual(['ordered', 'close', 'far']);
});

test('규격과 한 박스에 든 개수까지 같으면 먼저다', () => {
  const all = [product('unknown', 'SHRIMP CHIPS SPICY', { size: '' }), product('size', 'SHRIMP CHIPS SPICY'), product('box', 'SHRIMP CHIPS SPICY', { perBox: [20] })];
  expect(ids(line(), all)).toEqual(['box', 'size', 'unknown']);
});

test('비슷한 것이 없으면 아무것도 권하지 않는다. 많아도 다섯 개까지다', () => {
  expect(rankAlike(line(), [product('a', 'BEEF SHORT RIB'), product('b', '간장')])).toEqual([]);
  expect(rankAlike(line({ name: '' }), [product('a', '')])).toEqual([]);
  expect(rankAlike(line(), Array.from({ length: 9 }, (_, i) => product(`${i}`, 'SHRIMP CHIPS SPICY')))).toHaveLength(5);
});
