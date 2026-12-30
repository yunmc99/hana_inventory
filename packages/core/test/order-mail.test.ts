import { expect, test } from 'vitest';
import { orderMail, orderWords } from '../src';

const lines = [
  { code: 'NS2140', name: '새우깡', size: '20/75G', qty: 2, unit: 'box' as const },
  { code: null, name: '깻잎 통조림', size: '70g', qty: 5, unit: 'each' as const },
];
const ko = {
  shop: '하나마트',
  greeting: '안녕하세요, 하나마트입니다.\n아래 상품 발주 부탁드립니다.',
  closing: '배송 날짜를 답장으로 알려 주세요.\n감사합니다.',
  lang: 'ko' as const,
  date: '2026-12-29',
  lines,
};
const en = { ...ko, ...orderWords({ ...ko, shop: 'Hana Mart', lang: 'en' }), shop: 'Hana Mart', lang: 'en' as const, lines: [{ ...lines[0]!, name: 'SHRIMP CRACKER' }, { ...lines[1]!, name: 'PERILLA LEAF', qty: 1, size: '' }] };

test('한국어 발주 이메일', () => {
  expect(orderMail(ko).subject).toBe('하나마트 발주서 12월 29일');
  expect(orderMail(ko).text).toBe(`안녕하세요, 하나마트입니다.
아래 상품 발주 부탁드립니다.

1. NS2140  새우깡  20/75G  2박스
2. 코드 없음  깻잎 통조림  70g  5개

배송 날짜를 답장으로 알려 주세요.
감사합니다.`);
});

test('영어 발주 이메일은 인사말도 영어이고, 하나면 단수', () => {
  expect(orderMail(en).subject).toBe('Hana Mart purchase order, December 29');
  expect(orderMail(en).text).toBe(`Hello, this is Hana Mart.
Please process the order below.

1. NS2140  SHRIMP CRACKER  20/75G  2 boxes
2. No code  PERILLA LEAF  1 pc

Please reply with the delivery date.
Thank you.`);
});

test('이번 이메일에만 고친 인사말은 어느 언어든 그대로 들어간다', () => {
  expect(orderWords(ko)).toEqual({ greeting: ko.greeting, closing: ko.closing });
  expect(orderMail({ ...en, greeting: 'Hi!', closing: 'Rush, please.' }).text).toMatch(/^Hi!\n\n1\. NS2140[^]*\n\nRush, please\.$/);
});

test('인사말을 비우면 빈 줄로 시작하지 않는다', () => {
  expect(orderMail({ ...ko, greeting: ' ', closing: '' }).text).toBe('1. NS2140  새우깡  20/75G  2박스\n2. 코드 없음  깻잎 통조림  70g  5개');
});
