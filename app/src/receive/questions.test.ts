import type { AskView, InvoiceView, LineView, ProductRow } from '@hana/core';
import { cardsOf } from './questions';

const NOW = new Date(2026, 11, 30);
const product = (name: string, more: Partial<ProductRow> = {}) => ({ id: name, name, size: '47g', stock: 7, perBox: 40, art: 'snack', photoId: null, ...more }) as unknown as ProductRow;
const line = (more: Partial<LineView> = {}): LineView => ({
  id: 'l1', page: 1, area: { x: 0.1, y: 0.2, w: 0.8, h: 0.02 }, code: 'NS2155', name: 'CHOCO STICK', size: '40/47G', barcode: null, qty: 3, unit: 'box', unitPrice: 360_000, amount: 1_080_000,
  product: product('초코 막대과자'), supply: false, perBox: 40, lbCount: null, got: null, state: 'ask', ...more,
});
const ask = (kind: AskView['kind'], more: Partial<AskView> = {}): AskView => ({ kind, lineId: 'l1', order: null, parts: [], like: [], suggest: null, last: null, ...more });
const view = (more: Partial<InvoiceView> = {}): InvoiceView => ({
  id: 'v', state: 'checking', error: null, supplier: { id: 's', name: '가나상사' }, supplierName: null, number: 'A-1', date: '2026-12-26', total: 1_080_000, sum: 1_080_000,
  pages: [{ n: 1, fileId: 'f1', width: 850, height: 1100 }], missingPages: [], problems: [], duplicate: null, twice: null, counted: [], lines: [line()], charges: [], asks: [], leftToCheck: 0, leftToAsk: 0, canFinish: false, done: null, ...more,
});
const first = (more: Partial<InvoiceView>) => cardsOf(view(more), NOW)[0]!;
const one = (a: AskView, l: Partial<LineView> = {}) => first({ asks: [a], lines: [line(l)] });

test('먼저 회사, 그다음 두 번 찍은 장, 재고를 센 것, 빠진 장, 날짜, 번호, 줄마다, 합계는 맨 끝에 묻는다', () => {
  const v = view({ problems: ['number', 'date', 'pages', 'counted', 'twice', 'total'], missingPages: [2], twice: { n: 1, like: 1 }, counted: ['초코 막대과자'], asks: [ask('free')] });
  expect(cardsOf(v, NOW).map((c) => c.key)).toEqual(['twice', 'counted', 'pages', 'date', 'number', 'free l1', 'total']);
  expect(cardsOf(view({ problems: ['supplier'] }), NOW).map((c) => c.key)).toEqual(['supplier']);
});

describe('못 읽은 숫자', () => {
  test('수량을 알아낼 수 있으면 그 수량을 묻는다', () => {
    const card = one(ask('unsure', { parts: ['qty'], suggest: 3 }));
    expect([card.ask, card.why]).toEqual(['초코 막대과자, 3박스 왔어요?', '수량이 잘 안 보여요. $108.00이면 3박스예요.']);
    expect(card.yes).toEqual({ text: '네, 3박스 왔어요', act: { line: 'l1', say: { fix: { qty: 3 } } } });
    expect(card.no).toMatchObject({ text: '아니요, 직접 넣을게요', act: { open: 'fix', line: { id: 'l1' } } });
  });

  test('가격과 금액도 나머지 숫자로 알아낸다', () => {
    const price = one(ask('unsure', { parts: ['unitPrice'], suggest: 360_000 }), { unitPrice: null });
    expect([price.ask, price.why]).toEqual(['초코 막대과자, 1박스 $36.00 맞아요?', '가격이 잘 안 보여요. 3박스에 $108.00이면 1박스 $36.00이에요.']);
    expect(price.yes.act).toEqual({ line: 'l1', say: { fix: { unitPrice: 360_000 } } });
    const amount = one(ask('unsure', { parts: ['amount'], suggest: 1_080_000 }), { amount: null });
    expect([amount.ask, amount.why]).toEqual(['초코 막대과자, 금액이 $108.00 맞아요?', '금액이 잘 안 보여요. 1박스 $36.00, 3박스면 $108.00이에요.']);
    expect(amount.yes.act).toEqual({ line: 'l1', say: { fix: { amount: 1_080_000 } } });
  });

  test('단위만 모르면 박스인지 낱개인지 고른다', () => {
    const card = one(ask('unsure', { parts: ['unit'] }), { unit: null });
    expect(card.ask).toBe('초코 막대과자, 3박스예요, 3개예요?');
    expect([card.yes, card.no]).toEqual([
      { text: '3박스예요', act: { line: 'l1', say: { fix: { unit: 'box' } } } },
      { text: '3개예요', act: { line: 'l1', say: { fix: { unit: 'each' } } } },
    ]);
  });

  test('알아낼 수 없으면 종이를 보고 넣게 하고, 그 장을 다시 찍을 수도 있다', () => {
    const card = one(ask('unsure', { parts: ['qty', 'amount'] }), { qty: null, amount: null, product: null, name: '' });
    expect([card.ask, card.why, card.yes.text]).toEqual(['NS2155, 숫자를 못 읽었어요', '수량, 금액을 종이에서 보고 넣어 주세요.', '직접 넣기']);
    expect(card.no).toBeUndefined();
    expect(card.links).toEqual([{ text: '이 장 다시 찍기', act: { open: 'page', n: 1 } }]);
  });
});

test('금액이 안 맞으면 맞는 수량을 권하고, 종이가 맞다고 할 수도 있다', () => {
  const card = one(ask('math', { suggest: 2 }), { amount: 720_000 });
  expect([card.ask, card.why]).toEqual(['초코 막대과자, 2박스예요?', '3박스에 1박스 $36.00이면 $108.00인데, invoice 금액은 $72.00이에요.']);
  expect(card.yes).toEqual({ text: '네, 2박스예요', act: { line: 'l1', say: { fix: { qty: 2 } } } });
  expect(card.no).toEqual({ text: '아니요, 종이에 이렇게 적혀 있어요', act: { line: 'l1', say: { answer: 'math', value: true } } });
  expect(card.links[0]).toMatchObject({ text: '숫자 고치기', act: { open: 'fix' } });
  const blind = one(ask('math'), { amount: 700_000 });
  expect([blind.ask, blind.yes.text]).toEqual(['초코 막대과자, 금액이 안 맞아요', '숫자 고치기']);
});

describe('처음 보는 상품', () => {
  const unknown = { product: null, perBox: null, name: 'POTATO CHIPS', qty: 2 };
  test('비슷한 상품이 있으면 그 상품인지 묻는다', () => {
    const card = one(ask('unknown', { like: [{ product: product('바삭 감자칩', { size: '60g', stock: 64 }), why: 'name', sizeDiffers: true }] }), unknown);
    expect([card.ask, card.why, card.match]).toMatchObject(['이 상품이랑 같은 거예요?', 'invoice에는 “POTATO CHIPS” 2박스예요.', { product: { name: '바삭 감자칩' }, note: '60g, 64개 남음', differs: '규격이 달라 보여요. invoice에는 40/47G' }]);
    expect(card.yes).toEqual({ text: '네, 같은 상품이에요', act: { line: 'l1', say: { bind: '바삭 감자칩' } } });
    expect([card.no!.text, ...card.links.map((l) => l.text)]).toEqual(['아니요, 새 상품이에요', '다른 상품 찾기', '나중에 정하기']);
  });
  test('비슷한 상품이 없으면 새 상품을 먼저 권한다', () => {
    const card = one(ask('unknown'), unknown);
    expect([card.ask, card.yes.text, card.no!.text, ...card.links.map((l) => l.text)]).toEqual(['처음 보는 상품이에요', '새 상품으로 추가', '있는 상품 찾기', '팔지 않는 소모품', '나중에 정하기']);
  });
  test('입고한 뒤에는 나중에 정하기가 없다', () => {
    const card = first({ state: 'done', asks: [ask('unknown')], lines: [line(unknown)] });
    expect(card.links.map((l) => l.text)).toEqual(['팔지 않는 소모품']);
  });
});

test('1박스 개수, 무게로 산 것의 개수', () => {
  const box = one(ask('per_box', { suggest: 40 }));
  expect([box.ask, box.why, box.yes, box.no]).toMatchObject(['초코 막대과자, 1박스에 40개예요?', 'invoice에는 규격이 “40/47G”라고 적혀 있어요.', { text: '네, 40개예요', act: { say: { answer: 'per_box', value: 40 } } }, { act: { open: 'perBox' } }]);
  const blind = one(ask('per_box'), { size: null });
  expect([blind.ask, blind.yes.text, blind.no]).toEqual(['초코 막대과자, 1박스에 몇 개예요?', '개수 넣기', undefined]);
  const meat = one(ask('lb_count'), { unit: 'lb', qty: 12.35 });
  expect([meat.ask, meat.why, meat.yes]).toMatchObject(['초코 막대과자, 몇 개 왔어요?', 'invoice에는 12.35 lb로 적혀 있어요. 재고에 넣을 개수를 세어 주세요.', { text: '개수 넣기', act: { open: 'came' } }]);
});

test('무상, 돌려보낸 것, 많이 바뀐 가격', () => {
  const free = one(ask('free'), { qty: 1, unitPrice: 0, amount: 0 });
  expect([free.ask, free.why, free.yes.act, free.no!.act]).toEqual(['초코 막대과자 1박스, 받으셨어요?', '금액이 $0이에요. 무상으로 온 것 같아요.', { line: 'l1', say: { answer: 'free', value: true } }, { line: 'l1', say: { answer: 'free', value: false } }]);
  const back = one(ask('negative'), { qty: -2, amount: -720_000 });
  expect([back.ask, back.why, back.yes.text, back.no!.text]).toEqual(['초코 막대과자 2박스, 돌려보낸 거예요?', '수량이 마이너스로 적혀 있어요.', '네, 재고에서 뺄게요', '아니요, 재고는 그대로예요']);
  const up = one(ask('price_jump', { last: 240_000 }));
  expect([up.ask, up.why, up.yes.act]).toEqual(['초코 막대과자, 1박스 $36.00 맞아요?', '지난번에는 $24.00이었어요. 많이 올랐어요.', { line: 'l1', say: { answer: 'price_jump', value: true } }]);
});

test('발주했는데 없는 물건은 종이 대신 상자를 보여준다', () => {
  const card = first({ asks: [{ ...ask('missing'), lineId: null, order: { lineId: 'o1', product: product('부침두부'), left: 2, unit: 'box', sentAt: new Date(2026, 11, 26, 9).toISOString() } }] });
  expect([card.ask, card.why, card.spot, card.goods?.map((p) => p.name)]).toEqual(['부침두부 2박스, 계속 기다릴까요?', '12월 26일에 발주했는데 invoice에 없어요.', null, ['부침두부']]);
  expect([card.yes, card.no]).toEqual([{ text: '네, 기다릴게요', act: { missing: 'o1', wait: true } }, { text: '아니요, 발주 취소할게요', act: { missing: 'o1', wait: false } }]);
  expect(card.links[0]).toMatchObject({ text: 'invoice에 있어요', act: { open: 'add', start: { name: '부침두부', qty: 2, unit: 'box' } } });
});

describe('invoice 전체에 대한 것', () => {
  test('재고를 셀 때 같이 셌는지', () => {
    const lines = ['A', 'B', 'C', 'D', 'E'].map((name, i) => line({ id: `l${i}`, product: product(name, { id: `p${i}` }) }));
    const products = ['p0', 'p1', 'p2', 'p3'];
    const card = first({ problems: ['counted'], counted: products, lines });
    expect([card.ask, card.why, card.goods?.length]).toEqual(['재고를 셀 때 이 물건도 같이 셌나요?', 'A, B 외 2가지를 invoice 날짜(12월 26일) 무렵이나 그 뒤에 셌어요.', 4]);
    // It says which products it was asked about: somebody may count another one meanwhile.
    expect([card.yes, card.no]).toEqual([{ text: '네, 같이 셌어요', act: { problem: { kind: 'counted', value: true, products } } }, { text: '아니요, 새로 왔어요', act: { problem: { kind: 'counted', value: false, products } } }]);
  });

  test('합계가 모자라면 빠진 상품을, 남으면 고치기를 먼저 권한다', () => {
    const short = first({ problems: ['total'], total: 1_560_000 });
    expect([short.why, short.yes.text, short.no!.text, ...short.links.map((l) => l.text)]).toEqual(['줄을 모두 더하면 $108.00인데 invoice 합계는 $156.00이에요. $48.00 모자라요.', '빠진 상품 넣기', '그냥 이대로 할게요', '합계 고치기']);
    const over = first({ problems: ['total'], total: 960_000 });
    expect([over.why, over.yes.text]).toEqual(['줄을 모두 더하면 $108.00인데 invoice 합계는 $96.00이에요. $12.00 많아요.', '합계 고치기']);
    const none = first({ problems: ['total'], total: null });
    expect([none.ask, none.yes]).toEqual(['합계가 $108.00 맞아요?', { text: '네, 맞아요', act: { problem: { kind: 'total', value: 1_080_000 } } }]);
  });

  test('빠진 장은 맨 뒤에 더하고, 같은 번호로 이미 입고했으면 그것을 보여준다', () => {
    const card = first({ problems: ['pages'], missingPages: [2, 3], pages: [1, 2].map((n) => ({ n, fileId: 'f', width: 1, height: 1 })) });
    expect([card.ask, card.why, card.yes, card.no!.text]).toEqual(['2번째 장이 없어요', '2, 3번째 장을 못 찾았어요.', { text: '2번째 장 찍기', act: { open: 'page', n: 3, no: 2 } }, '없는 채로 할게요']);
    const twice = first({ problems: ['duplicate'], duplicate: { id: 'old', doneAt: new Date(2026, 11, 28, 9).toISOString(), sure: true } });
    expect([twice.ask, twice.why, twice.yes.act, twice.no]).toEqual(['이미 입고한 invoice예요', '12월 28일에 같은 번호(A-1)로 입고했어요.', { open: 'other', id: 'old' }, { text: '이 invoice 지우기', act: { open: 'delete' } }]);
  });

  test('번호는 다른데 거래처와 날짜와 합계가 같으면 다른 invoice라고 할 수 있다', () => {
    const card = first({ problems: ['duplicate'], duplicate: { id: 'old', doneAt: new Date(2026, 11, 28, 9).toISOString(), sure: false } });
    expect([card.ask, card.why]).toEqual(['이미 입고한 invoice 같아요', '12월 28일에 입고한 것과 거래처, 날짜, 합계가 같아요.']);
    expect([card.yes, card.no, ...card.links]).toEqual([
      { text: '입고한 것 보기', act: { open: 'other', id: 'old' } },
      { text: '아니요, 다른 invoice예요', act: { problem: { kind: 'duplicate', value: 'old' } } },
      { text: '이 invoice 지우기', act: { open: 'delete' } },
    ]);
  });

  test('같은 장을 두 번 찍었으면 뒤에 찍은 사진을 뺀다', () => {
    const pages = [1, 3, 4].map((n) => ({ n, fileId: 'f', width: 1, height: 1 }));
    const card = first({ problems: ['twice'], pages, twice: { n: 4, like: 1 } });
    expect([card.ask, card.why, card.spot]).toEqual(['같은 장을 두 번 찍었어요?', '3번째 사진이 1번째 사진과 같은 장 같아요.', { page: 4, at: 'top' }]);
    expect([card.yes, card.no]).toEqual([{ text: '네, 3번째 사진을 뺄게요', act: { without: 4 } }, { text: '아니요, 다른 장이에요', act: { problem: { kind: 'twice', value: true } } }]);
  });

  test('처음 보는 회사', () => {
    const card = first({ problems: ['supplier'], supplier: null, supplierName: 'NEW DAWN FOODS' });
    expect([card.ask, card.why, card.yes, card.no!.text]).toEqual(['처음 보는 회사예요', 'invoice에는 “NEW DAWN FOODS”라고 적혀 있어요.', { text: '새 거래처로 추가', act: { open: 'newCompany' } }, '있는 거래처예요']);
    const nameless = first({ problems: ['supplier'], supplier: null });
    expect([nameless.ask, nameless.why, nameless.yes.text]).toEqual(['어느 거래처예요?', '종이에서 회사 이름을 못 찾았어요.', '거래처 고르기']);
  });
});

test('입고한 뒤에 저절로 알게 된 줄은 왔는지만 묻는다', () => {
  const card = first({ state: 'done', lines: [line({ state: 'check' }), line({ id: 'l2', state: 'ok' })] });
  expect([card.ask, card.yes, card.no]).toMatchObject(['초코 막대과자, 3박스 왔어요?', { text: '네, 3박스 왔어요', act: { line: 'l1', say: { ok: true } } }, { act: { open: 'came' } }]);
});
