import { cornersOf, isLeftover, outline, pickCode } from './pickCode';

const view = { width: 390, height: 844 };
const at = (data: string, x: number, y: number) => ({ data, corners: [{ x, y }, { x: x + 40, y }, { x: x + 40, y: y + 20 }, { x, y: y + 20 }] });

test('두 개가 보이면 가운데에 가까운 것, 아무것도 없으면 null', () => {
  const [edge, middle] = [at('edge', 10, 60), at('middle', 170, 400)];
  expect(pickCode([edge, middle], view)).toBe(middle);
  expect(pickCode([middle, edge], view)).toBe(middle);
  expect(pickCode([], view)).toBeNull();
});

test('자리를 모르는 바코드는 다른 것이 없을 때만 고른다', () => {
  const [lost, edge] = [{ data: 'lost', corners: [] }, at('edge', 10, 60)];
  expect(pickCode([lost, edge], view)).toBe(edge);
  expect(pickCode([lost], view)).toBe(lost);
});

test('모서리가 어떤 순서로 와도 테두리가 꼬이지 않는다', () => {
  const [a, b, c, d] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }, { x: 0, y: 5 }];
  // iOS sends bottom left, bottom right, top left, top right.
  expect(outline([d, c, a, b])).toEqual(outline([a, b, c, d]));
  expect(outline([a, b, c, d])).toEqual([a, b, c, d]);
});

test('모서리가 없으면 네모로 대신하고, 네모도 비었으면 자리를 모르는 것이다', () => {
  expect(cornersOf({ cornerPoints: [], bounds: { origin: { x: 1, y: 2 }, size: { width: 10, height: 4 } } })).toEqual([{ x: 1, y: 2 }, { x: 11, y: 2 }, { x: 11, y: 6 }, { x: 1, y: 6 }]);
  expect(cornersOf({ cornerPoints: [], bounds: { origin: { x: 0, y: 0 }, size: { width: 0, height: 0 } } })).toEqual([]);
});

test('방금 찍은 바코드는 카메라가 다시 켜진 뒤 잠깐은 무시한다', () => {
  const last = { code: 'A', seen: 1000 };
  expect(isLeftover('A', last, 2000)).toBe(true);
  expect(isLeftover('B', last, 2000)).toBe(false);
  expect(isLeftover('A', last, 4000)).toBe(false);
  expect(isLeftover('A', null, 2000)).toBe(false);
});
