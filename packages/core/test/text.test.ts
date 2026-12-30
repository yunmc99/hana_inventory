import { expect, test } from 'vitest';
import { codeKey, eun, nameKey, ro, similarity, tidyName, yeyo } from '../src';

test('상품코드는 공백과 대소문자를 안 가린다', () => {
  expect(codeKey(' ns 2140 ')).toBe('NS2140');
});

test('이름은 띄어쓰기, 괄호, 대소문자를 안 가린다', () => {
  expect(nameKey('신라면 (4P)')).toBe(nameKey('신 라면4p'));
  expect(nameKey('신라면')).not.toBe(nameKey('신라면 블랙'));
});

test('비슷한 이름', () => {
  expect(similarity('농심)신라면 (멀티)', '신라면 (농심) 멀티')).toBeGreaterThan(0.6);
  expect(similarity('신라면', '새우깡')).toBeLessThan(0.2);
  expect(similarity('신라면', '신라면')).toBe(1);
  expect(similarity('', '신라면')).toBe(0);
  // The flavour in brackets tells two products apart.
  expect(similarity('비빔면 (매운맛)', '비빔면 (순한맛)')).toBeLessThan(1);
});

test('거래처 품명에서 상품 이름만 남긴다', () => {
  const cases: [string, string][] = [
    ['농심)오징어짬뽕 8/4/4.370Z', '농심 오징어짬뽕'],
    ['농심)사리곰탕(멀티)8/4/110g', '농심 사리곰탕(멀티)'],
    ['청우)델로스-오리지날 10/11.102', '청우 델로스-오리지날'],
    ['야채전 15/300g(10.58oz)', '야채전'],
    ['모카골드커피믹스#10862', '모카골드커피믹스'],
    ['후추(오뚜기)순 #45042', '후추(오뚜기)순'],
    ['신라면 (4P)', '신라면 (4P)'],
    ['간장 701', '간장 701'],
    ['초)생조기오뎅', '초)생조기오뎅'],
    ['12/16oz', '12/16oz'],
  ];
  for (const [from, to] of cases) expect(tidyName(from), from).toBe(to);
});

test('ro: 받침에 따라 "로"나 "으로"를 붙인다', () => {
  expect(ro('얼큰 라면')).toBe('얼큰 라면으로');
  expect(ro('배 주스')).toBe('배 주스로');
  expect(ro('생강물')).toBe('생강물로');
  expect(ro('라면 (매운맛)')).toBe('라면 (매운맛)으로');
  expect(ro('비타민 3')).toBe('비타민 3으로');
  expect(ro('콜라 500ml')).toBe('콜라 500ml로');
});

test('eun: 받침에 따라 "은"이나 "는"을 붙인다', () => {
  expect(eun('새우깡')).toBe('새우깡은');
  expect(eun('배 주스')).toBe('배 주스는');
  expect(eun('생강물')).toBe('생강물은');
});

test('yeyo: 받침에 따라 "이에요"나 "예요"를 붙인다', () => {
  expect(yeyo('신라면')).toBe('신라면이에요');
  expect(yeyo('배 주스')).toBe('배 주스예요');
  expect(yeyo('생강물')).toBe('생강물이에요');
  expect(yeyo('라면 (매운맛)')).toBe('라면 (매운맛)이에요');
  expect(yeyo('양조간장 701')).toBe('양조간장 701이에요');
  expect(yeyo('비타민 2')).toBe('비타민 2예요');
});
