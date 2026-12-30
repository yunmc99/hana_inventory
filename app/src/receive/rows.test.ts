import type { DoneView, InvoiceView, LineView, ProductRow } from '@hana/core';
import { came, dayOf, gotNote, leftOut, nextOf, priceStep, rowOf, summary, totalOf, withAnswers } from './rows';

const product = (name: string) => ({ id: name, name, size: '47g', stock: 7, perBox: 40, art: 'snack', photoId: null }) as unknown as ProductRow;
const line = (more: Partial<LineView> = {}): LineView => ({
  id: 'l1', page: 1, area: null, code: 'NS2155', name: 'CHOCO STICK', size: '40/47G', barcode: null, qty: 3, unit: 'box', unitPrice: 360_000, amount: 1_080_000,
  product: product('초코 막대과자'), supply: false, perBox: 40, lbCount: null, got: null, state: 'check', ...more,
});

test('목록 한 줄: 몇 박스인지, 모두 몇 개인지, 얼마인지', () => {
  expect(rowOf(line())).toEqual({ name: '초코 막대과자', qty: '3박스', sub: '120개, 1박스 $36.00' });
  expect(rowOf(line({ unit: 'each', qty: 5, unitPrice: 0 }))).toEqual({ name: '초코 막대과자', qty: '5개', sub: '무상' });
  expect(rowOf(line({ unit: 'lb', qty: 12.35, unitPrice: 39_900, lbCount: 4 }))).toEqual({ name: '초코 막대과자', qty: '12.35 lb', sub: '4개, 1파운드 $3.99' });
});

test('확인한 줄: 온 것이 invoice와 다르면 얼마나 다른지 말한다', () => {
  expect(rowOf(line({ state: 'ok', got: 3 }))).toEqual({ name: '초코 막대과자', qty: '3박스', sub: '120개, 1박스 $36.00' });
  expect(rowOf(line({ state: 'ok', got: 2 }))).toEqual({ name: '초코 막대과자', qty: '2박스 옴', sub: '80개, 1박스 덜 옴', low: true });
  expect(rowOf(line({ state: 'ok', got: 4 }))).toEqual({ name: '초코 막대과자', qty: '4박스 옴', sub: '160개, 1박스 더 옴', low: true });
  expect(rowOf(line({ state: 'ok', got: 0 }))).toEqual({ name: '초코 막대과자', qty: '안 옴', sub: 'invoice에는 3박스', low: true });
  expect(rowOf(line({ state: 'ok', got: 0, unit: 'lb', qty: 12.35, lbCount: 0 }))).toMatchObject({ qty: '안 옴', sub: 'invoice에는 12.35 lb' });
  expect(rowOf(line({ state: 'ok', got: -2, qty: -2 }))).toEqual({ name: '초코 막대과자', qty: '−2박스', sub: '80개를 재고에서 빼요' });
  expect(rowOf(line({ state: 'ok', got: 0, qty: -2 }))).toEqual({ name: '초코 막대과자', qty: '−2박스', sub: '재고는 그대로예요' });
});

test('품절, 소모품, 나중에 정할 것', () => {
  expect(rowOf(line({ state: 'out', product: null }))).toEqual({ name: 'CHOCO STICK', qty: '품절', sub: '재고에 안 넣어요', low: true });
  expect(rowOf(line({ product: null, supply: true, perBox: null }))).toEqual({ name: 'CHOCO STICK', qty: '3박스', sub: '소모품, 재고에 안 넣어요' });
  expect(rowOf(line({ state: 'later', product: null }))).toEqual({ name: 'CHOCO STICK', qty: '나중에', sub: '3박스, 어느 상품인지 아직 몰라요' });
});

test('다음에 볼 줄은 아래에서 찾고, 없으면 처음부터 찾는다', () => {
  const lines = ['a', 'b', 'c', 'd'].map((id) => line({ id, state: id === 'c' ? 'ok' : 'check' }));
  expect([nextOf(lines), nextOf(lines, 'b'), nextOf(lines, 'd')]).toEqual(['a', 'd', 'a']);
  expect(nextOf(lines.map((l) => ({ ...l, state: 'ok' as const })), 'a')).toBeUndefined();
});

test('방금 누른 답은 서버의 답이 올 때까지 화면에 먼저 보인다', () => {
  const lines = [line(), line({ id: 'l2', unit: 'lb', qty: 12.35 })];
  const now = withAnswers(lines, { l1: { got: 2, until: 200 }, l2: { got: 4, until: Infinity } }, 100);
  expect(now).toMatchObject([{ state: 'ok', got: 2 }, { state: 'ok', got: 12.35, lbCount: 4 }]);
  // What was read after the server said yes is the truth, also when another phone changed it.
  expect(withAnswers(lines, { l1: { got: 2, until: 200 } }, 201)).toEqual(lines);
});

test('몇 가지, 몇 개가 재고에 들어가는지', () => {
  const lines = [line({ state: 'ok', got: 2 }), line({ id: 'l2', state: 'ok', got: 1 }), line({ id: 'l3', state: 'ok', got: 5, unit: 'each', product: product('새우칩') }), line({ id: 'l4', state: 'out' }), line({ id: 'l5', state: 'ok', got: 1, product: null, supply: true })];
  expect(summary(lines)).toBe('2가지, 125개');
  expect(summary([line({ state: 'ok', got: 0 })])).toBe('재고에 넣을 것이 없어요');
  expect(summary([line({ state: 'ok', got: -2, qty: -2 }), line({ id: 'l2', state: 'ok', got: 3 })])).toBe('1가지, 120개');
});

test('온 개수를 고르는 동안 어떻게 적히는지 말한다', () => {
  expect(gotNote(line(), 3)).toBe('invoice와 같아요');
  expect(gotNote(line(), 2)).toBe('1박스 덜 온 것으로 적고 80개만 넣어요');
  expect(gotNote(line(), 5)).toBe('2박스 더 온 것으로 적고 200개를 넣어요');
  expect(gotNote(line(), 0)).toBe('안 온 것으로 적고 재고에 안 넣어요');
  expect(gotNote(line({ product: null, supply: true, perBox: null }), 2)).toBe('1박스 덜 온 것으로 적어요');
  expect(gotNote(line({ unit: 'lb', qty: 12.35 }), 4)).toBe('재고에 4개를 넣어요');
  expect([came(line()), came(line({ got: 2 })), came(line({ unit: 'lb', qty: 12.35 })), came(line({ unit: 'lb', got: 12.35, lbCount: 4 }))]).toEqual([3, 2, null, 4]);
});

test('바뀐 가격은 센트로 말하고, 1달러부터는 달러로 말한다', () => {
  expect(priceStep(10_000, 9_000)).toEqual({ text: '10센트 내림', up: false });
  expect(priceStep(10_000, 10_050)).toEqual({ text: '0.5센트 오름', up: true });
  expect(priceStep(10_000, 10_005)).toEqual({ text: '1센트 안 되게 오름', up: true });
  expect(priceStep(100_000, 125_000)).toEqual({ text: '$2.50 오름', up: true });
});

test('재고에 안 넣은 것과 그 이유', () => {
  const done: DoneView = {
    stock: [], prices: [], later: 1, short: [],
    notAdded: [{ productId: 'm', name: '우유', count: 20, why: 'uncounted' }, { productId: 'n', name: '두부', count: 2, why: 'counted' }, { productId: 'o', name: '콜라', count: 24, why: 'received' }],
    waiting: [{ name: '보리차', qty: 1, unit: 'box' }],
  };
  const lines = [line({ id: 'a', state: 'ok', got: 3 }), line({ id: 'b', state: 'ok', got: 1 }), line({ id: 'c', state: 'ok', got: 0 }), line({ id: 'd', state: 'out' }), line({ id: 'e', state: 'ask', product: null }), line({ id: 'f', state: 'ok', got: 0, qty: -1 })];
  const v = { lines, done, problems: [], counted: [] } as unknown as InvoiceView;
  expect(leftOut(v)).toEqual([
    { key: 'e', name: 'CHOCO STICK', note: '나중에 정하기', line: 'e' },
    { key: 'b', name: '초코 막대과자', note: '2박스 덜 옴' },
    { key: 'c', name: '초코 막대과자', note: '3박스 안 옴' },
    { key: 'd', name: '초코 막대과자', note: '품절' },
    { key: 'wait 0', name: '보리차', note: '1박스 아직 안 옴' },
    { key: 'm uncounted', name: '우유', note: '20개, 안 센 상품이라 재고는 미확인이에요' },
    { key: 'n counted', name: '두부', note: '2개, 재고를 셀 때 같이 셌어요' },
    { key: 'o received', name: '콜라', note: '24개, 먼저 받았을 때 넣었어요' },
  ]);
  // It is known what it is, but not whether it was there when the stock was counted.
  const open = { ...v, lines: [line({ id: 'a', state: 'ok', got: 3, product: { ...line().product!, id: 'choco' } })], problems: ['counted'], counted: ['choco'] } as InvoiceView;
  expect(leftOut(open)[0]).toEqual({ key: 'a', name: '초코 막대과자', note: '나중에 정하기', line: 'a' });
});

test('월과 일만 넣으면 가장 가까운 지난 날이다', () => {
  const now = new Date(2026, 0, 5);
  expect(dayOf('1', '4', now)).toBe('2026-01-04');
  expect(dayOf('12', '30', now)).toBe('2025-12-30');
  expect([dayOf('2', '30', now), dayOf('13', '1', now), dayOf('', '4', now), dayOf('일', '4', now)]).toEqual([null, null, null, null]);
});

test('종이의 합계와 줄을 더한 값이 같은지 머리에 적는다', () => {
  const v = { total: 1_080_000, sum: 1_080_000 } as InvoiceView;
  expect(totalOf(v)).toEqual({ sum: '$108.00', note: '합계 맞음', low: false });
  expect(totalOf({ ...v, sum: 1_000_000 })).toEqual({ sum: '$108.00', note: '합계 안 맞음', low: true });
  expect(totalOf({ ...v, total: null })).toEqual({ sum: '$108.00', note: '합계 못 읽음', low: true });
});
