import { ARTS } from '@hana/core';
import { DRAWINGS } from './drawings';
import { rotateHue, toneOf } from './tone';

test('색을 돌려도 흰색과 회색은 그대로다', () => {
  expect(rotateHue('#FFFFFF', 200)).toBe('#ffffff');
  expect(rotateHue('#808080', 90)).toBe('#808080');
  expect(rotateHue('#D6361F', 0)).toBe('#d6361f');
  expect(rotateHue('#D6361F', 200)).not.toBe('#d6361f');
  expect(rotateHue('none', 200)).toBe('none');
});

test('같은 상품은 언제나 같은 색이고, 그림이 모두 있다', () => {
  expect(toneOf('ramen', 'a-1')).toBe(toneOf('ramen', 'a-1'));
  expect(new Set(Array.from({ length: 40 }, (_, i) => toneOf('ramen', `p-${i}`))).size).toBeGreaterThan(2);
  expect(toneOf('fish', 'p-3')).toBe(0);
  for (const art of ARTS) expect(DRAWINGS[art].length).toBeGreaterThan(0);
});
