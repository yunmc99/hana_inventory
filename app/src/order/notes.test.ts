import { movedText, receivedText, undoneText } from './notes';

const lines = [{ lineId: 'a', name: '새우칩' }, { lineId: 'b', name: '감자칩' }, { lineId: 'c', name: '콜라' }];

test('한 가지를 받으면 지금 재고를 말한다. 안 센 상품이면 그대로 미확인이라고 말한다', () => {
  expect(receivedText('가나상사', lines, [{ lineId: 'a', stock: 1_043 }])).toBe('새우칩 받음, 재고 1,043개');
  expect(receivedText('가나상사', lines, [{ lineId: 'b', stock: null }])).toBe('감자칩 받음. 안 센 상품이라 재고는 미확인이에요');
});

test('여러 가지를 받으면 몇 가지인지, 안 센 것이 몇 가지인지 말한다', () => {
  const all = [{ lineId: 'a', stock: 43 }, { lineId: 'b', stock: 5 }, { lineId: 'c', stock: null }];
  expect(receivedText('가나상사', lines, all.slice(0, 2))).toBe('가나상사 2가지 받음');
  expect(receivedText('가나상사', lines, all)).toBe('가나상사 3가지 받음. 안 센 1가지는 재고가 미확인이에요');
});

test('되돌려도 지금 재고를 말한다', () => {
  expect(undoneText(lines, [{ lineId: 'a', stock: 3 }])).toBe('새우칩 되돌림, 재고 3개');
  expect(undoneText(lines, [{ lineId: 'a', stock: null }])).toBe('새우칩 되돌림');
  expect(undoneText(lines, [{ lineId: 'a', stock: 3 }, { lineId: 'b', stock: 0 }])).toBe('2가지 되돌림');
});

test('다른 회사로 옮긴 상품을 두 가지까지 이름으로 말한다', () => {
  const moved = lines.map(({ name }) => ({ name, supplier: '다라유통' }));
  expect(movedText(moved.slice(0, 1))).toBe('거래 중지한 회사 대신 담았어요: 새우칩 (다라유통)');
  expect(movedText(moved)).toBe('거래 중지한 회사 대신 담았어요: 새우칩 (다라유통), 감자칩 (다라유통) 외 1가지');
});
