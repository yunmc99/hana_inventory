import { sameId } from './sameId';

test('같은 것을 다시 부탁하면 같은 번호, 달라지면 새 번호', () => {
  let n = 0;
  const idOf = sameId(() => `id-${++n}`);
  expect(idOf({ name: '가나상사' })).toBe('id-1');
  expect(idOf({ name: '가나상사' })).toBe('id-1');
  expect(idOf({ name: '다라유통' })).toBe('id-2');
  expect(idOf({ name: '가나상사' })).toBe('id-3');
});
