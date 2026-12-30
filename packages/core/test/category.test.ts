import { expect, test } from 'vitest';
import { CATEGORIES, guessCategory } from '../src';

test('이름으로 카테고리를 짐작한다', () => {
  expect(guessCategory('새우깡', 'SHRIMP CRACKER', false)).toEqual({ category: '과자', sub: '스낵' });
  expect(guessCategory('농심)신라면 (멀티)', '', false)).toEqual({ category: '라면과 국수', sub: '봉지라면' });
  expect(guessCategory('무슨 물건', 'SOMETHING', false)).toBeNull();
});

test('냉동 과자는 냉동식품의 빵과 디저트, 모르는 냉동은 냉동식품', () => {
  expect(guessCategory('초코 쿠키', '', true)).toEqual({ category: '냉동식품', sub: '빵과 디저트' });
  expect(guessCategory('무슨 물건', 'SOMETHING', true)).toEqual({ category: '냉동식품', sub: '' });
  expect(guessCategory('왕만두', '', true)).toEqual({ category: '냉동식품', sub: '만두' });
});

test('카테고리는 14개이고, 짐작한 세부 종류는 모두 그 안에 있다', () => {
  expect(CATEGORIES).toHaveLength(14);
  expect(CATEGORIES[0]).toEqual({ name: '과자', subs: ['스낵', '초콜릿', '쿠키와 빵', '사탕과 젤리'] });
  for (const name of ['새우깡', '초코파이', '왕만두', '고추장', '쌀', '참치캔', '김치', '떡국떡', '두부', '김', '커피믹스', '수세미']) {
    const hit = guessCategory(name, '', false);
    const category = CATEGORIES.find((c) => c.name === hit?.category);
    expect(category, name).toBeDefined();
    if (hit!.sub) expect(category!.subs, name).toContain(hit!.sub);
  }
});

test('한글 단어의 끝을 알아본다', () => {
  expect(guessCategory('고구마칩(오리지널)', '', false)).toEqual({ category: '과자', sub: '스낵' });
  expect(guessCategory('칩셋', '', false)).toBeNull();
});
