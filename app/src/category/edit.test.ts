import type { Category } from '@hana/core';
import { addSub, formOf, isNew, read, remove, renamed, restore } from './edit';

const snacks: Category = { id: 'c1', name: '과자', art: 'bag', subs: ['스낵', '초콜릿', '쿠키와 빵'], counts: { 스낵: 160 }, total: 374, low: 2 };
const start = formOf(snacks);
const named = (i: number, name: string) => ({ ...start, subs: start.subs.map((s, n) => (n === i ? { ...s, name } : s)) });

test('바꾼 것만 보낸다. 그래야 다른 휴대폰이 바꾼 것이 남는다', () => {
  expect(read(start, start)).toEqual({ patch: {} });
  expect(read(start, { ...start, name: ' 과자 ' })).toEqual({ patch: {} });
  expect(read(start, { ...start, art: 'pie' })).toEqual({ patch: { art: 'pie' } });
  expect(read(start, { ...start, name: '주전부리' })).toEqual({ patch: { name: '주전부리' } });
});

test('이름을 바꾼 종류는 옛 이름을 같이 보내고, 뺀 종류는 안 보내고, 새 종류는 끝에 붙는다', () => {
  let form = named(2, ' 쿠키 ');
  form = { ...form, subs: remove(form.subs, form.subs[1]!.key) };
  form = { ...form, subs: addSub(form.subs) };
  form = { ...form, subs: form.subs.map((s) => (isNew(s) ? { ...s, name: '쌀과자' } : s)) };
  expect(read(start, form)).toEqual({ patch: { seen: ['스낵', '초콜릿', '쿠키와 빵'], subs: [{ was: '스낵', name: '스낵' }, { was: '쿠키와 빵', name: '쿠키' }, { name: '쌀과자' }] } });
  expect(form.subs.map(renamed)).toEqual([false, false, true, false]);
});

test('있던 종류를 빼면 되돌릴 수 있게 남고, 새로 넣던 종류를 빼면 바로 없어진다', () => {
  const out = remove(start.subs, start.subs[0]!.key);
  expect(out.map((s) => s.out)).toEqual([true, undefined, undefined]);
  expect(restore(out, out[0]!.key)).toEqual(start.subs);
  const more = addSub(addSub(start.subs));
  expect(new Set(more.map((s) => s.key)).size).toBe(5);
  expect(remove(more, more[3]!.key)).toHaveLength(4);
  const again = addSub(remove(more, more[3]!.key));
  expect(new Set(again.map((s) => s.key)).size).toBe(5);
});

test('비워 둔 새 종류는 없는 것이고, 있던 종류의 이름을 지우면 막는다', () => {
  expect(read(start, { ...start, subs: addSub(start.subs) })).toEqual({ patch: {} });
  expect(read(start, named(0, ' '))).toEqual({ problem: '종류 이름을 넣어 주세요' });
  expect(read(start, { ...start, name: ' ' })).toEqual({ problem: '이름을 넣어 주세요' });
});

test('띄어쓰기만 다른 종류도 같은 종류다. 뺀 종류의 이름은 다시 써도 된다', () => {
  expect(read(start, named(0, '쿠키와빵'))).toEqual({ problem: '같은 종류가 두 개 있어요' });
  const form = named(0, '쿠키와빵');
  expect(read(start, { ...form, subs: remove(form.subs, form.subs[2]!.key) })).toHaveProperty('patch');
});
