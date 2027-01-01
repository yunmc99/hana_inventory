import { cover, looks } from './looks';

const near = (p: { x: number; y: number }, x: number, y: number) => {
  expect(p.x).toBeCloseTo(x);
  expect(p.y).toBeCloseTo(y);
};

test('화면에 보이는 부분만 읽는다: 화면보다 넓은 영상은 양옆이, 긴 영상은 위아래가 잘린다', () => {
  expect(cover({ width: 1000, height: 1000 }, { width: 100, height: 200 })).toEqual({ x: 250, y: 0, width: 500, height: 1000 });
  expect(cover({ width: 500, height: 2000 }, { width: 100, height: 200 })).toEqual({ x: 0, y: 500, width: 500, height: 1000 });
});

test('한 번은 그대로, 한 번은 45도 돌려서 보고, 찾은 자리는 둘 다 화면의 자리로 돌려준다', () => {
  const [straight, turned] = looks({ x: 250, y: 0, width: 500, height: 1000 });
  expect(straight).toMatchObject({ width: 500, height: 1000, angle: 0 });
  near(straight.place({ x: 20, y: 30 }), 20, 30);
  // The middle stays the middle. What was right of it is now below and right of it.
  expect(turned.width).toBe(707);
  near(turned.place({ x: 353.5, y: 353.5 }), 250, 500);
  const step = 100 / Math.SQRT2;
  near(turned.place({ x: 353.5 + step, y: 353.5 + step }), 350, 500);
});
