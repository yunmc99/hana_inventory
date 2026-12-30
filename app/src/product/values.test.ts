import { changes, type Form, formOf, read } from './values';

const form = (part: Partial<Form>): Form => ({ ...formOf({ name: '초코 파이' }), ...part });

test('이름만 있어도 되고, 빈 칸은 모르는 값이다', () => {
  expect(read(form({}))).toEqual({ values: { name: '초코 파이', size: '', categoryId: null, sub: '', price: null, perBox: null }, count: null });
});

test('쉼표와 달러 표시는 받는다', () => {
  expect(read(form({ price: '$1,205.5', perBox: '1,000', count: '1,240' }))).toEqual({
    values: { name: '초코 파이', size: '', categoryId: null, sub: '', price: 12_055_000, perBox: 1000 },
    count: 1240,
  });
});

test.each([
  [{ name: '  ' }, '이름을 넣어 주세요'],
  [{ price: '5.9x' }, '판매가는 숫자로 넣어 주세요'],
  [{ price: '-1' }, '판매가는 숫자로 넣어 주세요'],
  [{ perBox: '0' }, '1박스 개수는 1 이상 숫자로 넣어 주세요'],
  [{ perBox: '12.5' }, '1박스 개수는 1 이상 숫자로 넣어 주세요'],
  [{ count: '많음' }, '지금 개수는 숫자로 넣어 주세요'],
])('%j는 저장하지 않고 이유를 말한다', (part, problem) => {
  expect(read(form(part))).toEqual({ problem });
});

test('고칠 때는 바뀐 것만 보낸다. 다른 휴대폰이 그사이 고친 칸을 덮지 않는다', () => {
  const before = { name: '초코 파이', size: '12개입', categoryId: 'c', sub: '', price: 59_000, perBox: null };
  expect(changes(before, { ...before, perBox: 8, price: null })).toEqual({ perBox: 8, price: null });
  expect(changes(before, { ...before })).toEqual({});
});
