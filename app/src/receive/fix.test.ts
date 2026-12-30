import type { LineView } from '@hana/core';
import { fits, formOf, read } from './fix';

const line = { code: 'NS2155', name: 'CHOCO', qty: 3, unit: 'box', unitPrice: 360_000, amount: 1_080_000 } as LineView;

test('고칠 숫자는 읽은 그대로 시작하고, 못 읽은 칸은 비어 있다', () => {
  expect(formOf(line)).toEqual({ code: 'NS2155', name: 'CHOCO', qty: '3', unit: 'box', price: '36.00', amount: '108.00' });
  expect(formOf({ ...line, qty: null, unit: null, amount: null })).toMatchObject({ qty: '', unit: null, amount: '' });
});

test('수량에 가격을 곱해서 금액과 맞는지 말한다', () => {
  const form = formOf(line);
  expect(fits(form)).toEqual({ text: '3박스면 $108.00, invoice 금액은 $108.00', ok: true });
  expect(fits({ ...form, qty: '2' })).toEqual({ text: '2박스면 $72.00, invoice 금액은 $108.00', ok: false });
  expect(fits({ ...form, unit: 'each', qty: '2', amount: '' })).toEqual({ text: '2개면 $72.00', ok: null });
  expect(fits({ ...form, qty: '' })).toBeNull();
});

test('빠지거나 숫자가 아닌 칸을 말한다', () => {
  const form = formOf(line);
  expect(read(form)).toEqual({ fix: { code: 'NS2155', qty: 3, unit: 'box', unitPrice: 360_000, amount: 1_080_000 } });
  expect(read({ ...form, qty: '12.35', unit: 'lb', amount: '' })).toMatchObject({ fix: { qty: 12.35, unit: 'lb', amount: 4_446_000 } });
  expect(read({ ...form, qty: '-2', amount: '-72' })).toMatchObject({ fix: { qty: -2, amount: -720_000 } });
  expect(read({ ...form, qty: '두 개' })).toEqual({ problem: '수량은 숫자로 넣어 주세요' });
  expect(read({ ...form, qty: '0' })).toEqual({ problem: '수량은 숫자로 넣어 주세요' });
  expect(read({ ...form, qty: '2.5' })).toEqual({ problem: '박스와 개수는 소수 없이 넣어 주세요' });
  expect(read({ ...form, unit: null })).toEqual({ problem: '박스인지 낱개인지 골라 주세요' });
  expect(read({ ...form, price: '' })).toEqual({ problem: '가격은 숫자로 넣어 주세요' });
  expect(read({ ...form, amount: '많이' })).toEqual({ problem: '금액은 숫자로 넣어 주세요' });
});

test('마이너스 가격으로 읽었으면 돌려보낸 수량으로 바꿔서 보여준다', () => {
  const form = formOf({ ...line, qty: 1, unitPrice: -360_000, amount: -360_000 });
  expect(form).toMatchObject({ qty: '-1', price: '36.00', amount: '-36.00' });
  expect(read(form)).toMatchObject({ fix: { qty: -1, unitPrice: 360_000, amount: -360_000 } });
  expect(formOf({ ...line, qty: null, unitPrice: -360_000 })).toMatchObject({ qty: '', price: '36.00' });
});
