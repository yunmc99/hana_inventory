import type { SupplierInput } from '@hana/core';
import { type Form, formOf, read } from './form';

const known: SupplierInput = { name: '가나상사', email: 'order@gana.example', emailLang: 'ko', phone: null, minOrder: 3_000_000, shipFee: null, memo: '' };
const typed = (part: Partial<Form>) => read({ ...formOf(known), ...part });

test('저장된 것을 그대로 읽으면 그대로다', () => {
  expect(read(formOf(known))).toEqual({ input: known });
  expect(formOf(known).minOrder).toBe('300.00');
});

test('빈칸은 없는 것이고, 앞뒤 빈칸은 버린다', () => {
  expect(typed({ name: ' 가나상사 ', email: ' ', phone: ' 303-555-0142 ', minOrder: '' })).toEqual({ input: { ...known, email: null, phone: '303-555-0142', minOrder: null } });
});

test('이름이 없거나 금액이 숫자가 아니면 어디가 틀렸는지 말한다', () => {
  expect(typed({ name: ' ' })).toEqual({ problem: '이름을 적어 주세요.' });
  expect(typed({ minOrder: '삼백' })).toEqual({ problem: '최소 주문은 숫자로 적어 주세요.' });
  expect(typed({ shipFee: '-5' })).toEqual({ problem: '배송비는 숫자로 적어 주세요.' });
});
