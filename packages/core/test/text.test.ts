import { expect, test } from 'vitest';
import { codeKey, nameKey, similarity } from '../src';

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
