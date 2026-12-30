import type { PhotoAdded } from '@hana/core';
import { change, type Shot, stateOf } from './shots';

const good: PhotoAdded = { photoId: 'p1', width: 2600, height: 3467, problem: null, area: null };
const blurry: PhotoAdded = { ...good, photoId: 'p2', problem: 'blurry', area: { x: 0, y: 0.4, w: 1, h: 0.2 } };
const three: Shot[] = [1, 2, 3].map((key) => ({ key, uri: `file://${key}` }));

test('찍은 사진은 찍은 순서대로 쌓이고, 지워도 순서가 남는다', () => {
  const shots = change(three, { drop: 2 });
  expect(shots.map((s) => s.key)).toEqual([1, 3]);
  expect(change(shots, { add: { key: 4, uri: 'file://4' } }).map((s) => s.key)).toEqual([1, 3, 4]);
});

test('다 보내지고 흐린 것도 없어야 끝난다', () => {
  expect(stateOf([])).toMatchObject({ ready: null, sending: false });
  let shots = change(three.slice(0, 2), { sent: 1, photo: good });
  expect(stateOf(shots)).toMatchObject({ ready: null, sending: true, bad: undefined, lost: undefined });
  shots = change(shots, { sent: 2, photo: blurry });
  expect(stateOf(shots)).toMatchObject({ ready: null, sending: false, bad: { key: 2 } });
  shots = change(shots, { keep: 2 });
  expect(stateOf(shots)).toMatchObject({ ready: ['p1', 'p2'], bad: undefined });
});

test('못 보낸 사진은 이유와 함께 남고, 다시 보내면 이유가 사라진다', () => {
  let shots = change(three.slice(0, 1), { lost: 1, why: '인터넷이 끊겼어요.' });
  expect(stateOf(shots)).toMatchObject({ ready: null, sending: false, lost: { key: 1, problem: '인터넷이 끊겼어요.' } });
  shots = change(shots, { again: 1 });
  expect(stateOf(shots)).toMatchObject({ sending: true, lost: undefined });
});

test('이미 지운 사진의 답이 늦게 와도 다시 생기지 않는다', () => {
  expect(change(change(three, { drop: 3 }), { sent: 3, photo: good })).toHaveLength(2);
});
