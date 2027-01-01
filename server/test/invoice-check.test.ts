import type { InvoiceRow, InvoiceView, KnownSupplier, ReadPage, ScanResult } from '@hana/core';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { clearOldFiles } from '../src/files/clean';
import { ReadError } from '../src/invoices/ocr/pool';
import { charge, item, page } from './fake-reader';
import { GANA, invoicePdf } from './fixtures/invoice';
import { testApp, type TestApp } from './helpers';
import { shop } from './shop';

const DAY = 86_400_000;
let t: TestApp;
let s: ReturnType<typeof shop>;
beforeAll(async () => {
  t = await testApp();
  s = shop(t);
});
beforeEach(() => t.db.query('truncate product, supplier, invoice, file cascade'));
afterAll(() => t.close());

let photos = 0;
const photo = async () => (await t.one<{ id: string }>(`insert into file (mime, bytes, sha256, created_at) values ('image/jpeg', $1, '', $2) returning id`, [Buffer.from(`photo ${++photos}`), new Date(t.clock.at)])).id;
const view = async (id: string): Promise<InvoiceView> => {
  const res = await t.get(`/api/invoices/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
};
const list = async (): Promise<InvoiceRow[]> => (await t.get('/api/invoices')).json();
/** Puts these pages in and waits until they are read. */
async function put(...pages: (ReadPage | Error)[]): Promise<string> {
  t.reader.will(...pages);
  const photoIds: string[] = [];
  for (const _ of pages) photoIds.push(await photo());
  const res = await t.post('/api/invoices', { photoIds });
  expect(res.statusCode, res.body).toBe(200);
  await t.app.reading.idle();
  return res.json().id;
}
const said = (res: { statusCode: number; json: () => { message?: string } | null }) => [res.statusCode, res.json()?.message ?? null] as const;
const FINE = [200, null];
const say = async (id: string, line: string, body: object) => said(await t.post(`/api/invoices/${id}/lines/${line}`, body));
const problem = async (id: string, kind: string, value: unknown) => said(await t.post(`/api/invoices/${id}/problem`, { kind, value }));
const kinds = (v: InvoiceView) => v.asks.map((a) => a.kind);
const states = (v: InvoiceView) => v.lines.map((l) => l.state);

/** 가나상사 sells shrimp chips (NS2140) and choco sticks (NS2155). */
async function two() {
  const chips = await s.add('새우칩', 3, { size: '75g' });
  const sticks = await s.add('초코스틱', 3, { size: '47g' });
  const chipsItem = await s.sells(chips, '가나상사', 220_000, { code: 'NS2140', name: 'SHRIMP CHIPS SPICY', size: '20/75G', perBox: 20 });
  const sticksItem = await s.sells(sticks, '가나상사', 360_000, { code: 'NS2155', name: 'CHOCO STICK ORIGINAL', size: '40/47G', perBox: 40 });
  // Registered and counted a month ago.
  await t.db.query('delete from pre_receipt');
  await t.db.query('update product set counted_at = $1', [new Date(t.clock.at - 30 * DAY)]);
  return { chips, sticks, chipsItem, sticksItem };
}
const CHIPS = item('NS2140', 'SHRIMP CHIPS SPICY', 2, '22.00');
const STICKS = item('NS2155', 'CHOCO STICK ORIGINAL', 3, '36.00', { size: '40/47G' });

test('올리면 reading이고, 읽고 나면 checking이다. 그림은 읽은 것으로 보여준다', async () => {
  const { chips } = await two();
  const release = t.reader.hold();
  t.reader.will(page([CHIPS, STICKS, charge('DELIVERY', '15.00')]));
  const { id } = (await t.post('/api/invoices', { photoIds: [await photo()] })).json();
  expect(await view(id)).toMatchObject({ state: 'reading', pages: [{ n: 1, fileId: null }], lines: [], canFinish: false });
  release();
  await t.app.reading.idle();
  const v = await view(id);
  expect(v).toMatchObject({ state: 'checking', supplier: { name: '가나상사' }, number: 'GT-1', date: '2026-12-22', problems: [], asks: [], leftToCheck: 2, leftToAsk: 0, canFinish: false });
  expect(v.total).toBe(v.sum);
  expect(v.charges).toMatchObject([{ name: 'DELIVERY', amount: 150_000 }]);
  expect(v.lines[0]).toMatchObject({ product: { id: chips, name: '새우칩' }, qty: 2, unit: 'box', unitPrice: 220_000, amount: 440_000, perBox: 20, state: 'check', got: null, page: 1 });
  expect((await t.get(`/api/files/${v.pages[0]!.fileId}`)).body).toContain('page of photo');
  // The reader got to know the company and its codes.
  expect(t.reader.asked.at(-1)!.suppliers).toEqual([expect.objectContaining({ name: '가나상사', codes: ['NS2140', 'NS2155'] })]);
});

test('PDF는 장마다 읽는다', async () => {
  await two();
  t.reader.will(page([CHIPS], { pageNo: 1, pageCount: 2, total: null }), page([STICKS], { pageNo: 2, pageCount: 2, total: '152.00' }));
  const pdf = await t.one<{ id: string }>(`insert into file (mime, bytes, sha256) values ('application/pdf', $1, '') returning id`, [invoicePdf([GANA, GANA])]);
  const { id } = (await t.post('/api/invoices', { pdfId: pdf.id })).json();
  await t.app.reading.idle();
  expect(t.reader.asked.slice(-2).map((a) => [a.bytes.slice(0, 4), a.page])).toEqual([['%PDF', 1], ['%PDF', 2]]);
  expect(await view(id)).toMatchObject({ state: 'checking', problems: [], lines: [{ page: 1 }, { page: 2 }] });
});

test('여러 장을 한꺼번에 읽어도 장마다 제 줄을 갖는다. 한 장을 못 읽으면 그 장만 다시 읽는다', async () => {
  await two();
  const SEAWEED = item('NS3000', 'DRIED SEAWEED', 1, '9.00');
  const on: Record<string, ReadPage | Error> = {};
  const photoIds: string[] = [];
  for (const read of [page([CHIPS], { pageNo: 1 }), new ReadError('Too dark.'), page([SEAWEED], { pageNo: 3 })]) {
    photoIds.push(await photo());
    on[`photo ${photos}`] = read;
  }
  const dark = `photo ${photos - 1}`;
  const release = t.reader.hold();
  const asked: string[] = [];
  const reading = vi.spyOn(t.reader, 'photo').mockImplementation(async (bytes, suppliers) => {
    const name = bytes.toString();
    asked.push(name);
    t.reader.will(on[name]!);
    return read(bytes, suppliers);
  });
  const read = (bytes: Buffer, suppliers: KnownSupplier[]) => t.reader.pdfPage(bytes, 1, suppliers);
  t.reader.atOnce = 3;
  try {
    const { id } = (await t.post('/api/invoices', { photoIds })).json();
    await vi.waitFor(() => expect(asked).toHaveLength(3));
    release();
    await t.app.reading.idle();
    expect(await view(id)).toMatchObject({ state: 'failed', error: expect.stringContaining('2번째 장') });

    on[dark] = page([STICKS], { pageNo: 2 });
    expect(said(await t.post(`/api/invoices/${id}/read`))).toEqual(FINE);
    await t.app.reading.idle();
    expect(asked.slice(3)).toEqual([dark]);
    const v = await view(id);
    expect(v.state).toBe('checking');
    expect(Object.fromEntries(v.lines.map((l) => [l.code, l.page]))).toEqual({ NS2140: 1, NS2155: 2, NS3000: 3 });
  } finally {
    release();
    reading.mockRestore();
    t.reader.atOnce = 1;
  }
});

test('읽는 중에 지우면 남은 장은 읽지 않고, 다시 찍은 장은 새 사진만 읽는다', async () => {
  const asked = t.reader.asked.length;
  const names = () => t.reader.asked.slice(asked).map((a) => a.bytes);
  const release = t.reader.hold();
  t.reader.will(page([CHIPS]), page([CHIPS]), page([STICKS]));
  const gone = (await t.post('/api/invoices', { photoIds: [await photo(), await photo()] })).json().id;
  const kept = (await t.post('/api/invoices', { photoIds: [await photo(), await photo()] })).json().id;
  const [first, , third, old] = [3, 2, 1, 0].map((back) => `photo ${photos - back}`);
  await vi.waitFor(() => expect(names().sort()).toEqual([first, third].sort()));
  expect(said(await t.del(`/api/invoices/${gone}`))).toEqual(FINE);
  expect(said(await t.put(`/api/invoices/${kept}/pages/2`, { photoId: await photo() }))).toEqual(FINE);
  release();
  await t.app.reading.idle();
  expect(names().sort()).toEqual([first, third, `photo ${photos}`].sort());
  expect(names()).not.toContain(old);
  expect((await view(kept)).state).toBe('checking');
});

test('읽기에 실패하면 failed이고, 다시 하면 읽는다. 상품 줄이 하나도 없어도 failed다', async () => {
  await two();
  const id = await put(new ReadError('It stopped.'));
  expect(await view(id)).toMatchObject({ state: 'failed', error: '1번째 장을 못 읽었어요. 다시 읽거나 다시 찍어 주세요.' });
  expect(await list()).toMatchObject([{ id, state: 'failed' }]);
  t.reader.will(page([CHIPS]));
  expect(said(await t.post(`/api/invoices/${id}/read`))).toEqual(FINE);
  await t.app.reading.idle();
  expect(await view(id)).toMatchObject({ state: 'checking', error: null });

  const empty = await put(page([], { number: 'GT-2' }));
  expect(await view(empty)).toMatchObject({ state: 'failed', error: '상품 줄을 못 찾았어요. invoice 전체가 보이게 다시 찍어 주세요.' });
});

test('서버가 읽는 중에 꺼졌다 켜지면 다시 읽는다', async () => {
  await two();
  const id = await put(page([CHIPS]));
  await t.db.query(`update invoice set state = 'reading'`);
  await t.db.query('update invoice_page set read = null, file_id = null, fresh = true');
  t.reader.will(page([CHIPS, STICKS]));
  await t.app.reading.resume();
  await t.app.reading.idle();
  expect(await view(id)).toMatchObject({ state: 'checking', lines: [{ code: 'NS2140' }, { code: 'NS2155' }] });
});

test('이미 있는 상품은 check, 걸린 줄은 ask에만 나온다. 답하면 확인한 상품이 된다', async () => {
  await two();
  const id = await put(page([CHIPS, { ...STICKS, qty: null, unsure: ['qty'] }], { total: '152.00' }));
  let v = await view(id);
  expect(states(v)).toEqual(['check', 'ask']);
  expect(v.asks).toMatchObject([{ kind: 'unsure', lineId: v.lines[1]!.id, parts: ['qty'], suggest: 3, last: 360_000 }]);
  expect([v.leftToCheck, v.leftToAsk]).toEqual([1, 1]);
  expect(await say(id, v.lines[1]!.id, { ok: true })).toEqual([409, '애매한 것부터 정해 주세요.']);

  expect(await say(id, v.lines[1]!.id, { fix: { qty: 3 } })).toEqual(FINE);
  expect(await say(id, v.lines[0]!.id, { got: 1 })).toEqual(FINE);
  v = await view(id);
  expect(v.lines.map((l) => [l.state, l.qty, l.got])).toEqual([['ok', 2, 1], ['ok', 3, 3]]);
  expect(v).toMatchObject({ leftToCheck: 0, leftToAsk: 0, canFinish: true });

  // Looking at it once more.
  await say(id, v.lines[0]!.id, { again: true });
  expect(states(await view(id))).toEqual(['check', 'ok']);
  await say(id, v.lines[0]!.id, { ok: true });
  expect((await view(id)).lines[0]).toMatchObject({ state: 'ok', got: 2 });
});

test('숫자를 고치면 계산과 합계를 다시 본다. 아직 확인 안 한 줄은 그대로 확인할 줄이다', async () => {
  await two();
  const id = await put(page([{ ...CHIPS, amount: '66.00' }, STICKS], { total: '174.00' }));
  let v = await view(id);
  expect(v.asks).toMatchObject([{ kind: 'math', suggest: 3 }]);
  await say(id, v.lines[0]!.id, { answer: 'math', value: true });
  expect((await view(id)).lines[0]).toMatchObject({ state: 'ok', got: 2 });
  // The numbers are not what was agreed to any more.
  await say(id, v.lines[0]!.id, { fix: { unitPrice: 230_000 } });
  expect(kinds(await view(id))).toEqual(['math']);
  await say(id, v.lines[0]!.id, { fix: { qty: 3, unitPrice: 220_000 } });
  await say(id, v.lines[1]!.id, { fix: { qty: 2, amount: 720_000 } });
  v = await view(id);
  expect(v.lines.map((l) => [l.state, l.qty])).toEqual([['ok', 3], ['check', 2]]);
  expect(v.problems).toEqual(['total']);
  expect([v.sum, v.total]).toEqual([1_380_000, 1_740_000]);
  await problem(id, 'total', 1_380_000);
  expect((await view(id)).problems).toEqual([]);
});

test('거래처 이름이 띄어쓰기만 다르면 그 거래처다. 모르는 회사면 읽은 이름을 보여주고, 정하면 줄을 다시 찾는다', async () => {
  await two();
  expect((await view(await put(page([CHIPS], { supplier: '가나 상사' })))).supplier).toMatchObject({ name: '가나상사' });

  const id = await put(page([CHIPS, { ...STICKS, code: 'NS2l55' }], { supplier: 'GANA TRADING INC.', number: 'GT-2' }));
  let v = await view(id);
  expect(v).toMatchObject({ supplier: null, supplierName: 'GANA TRADING INC.', problems: ['supplier'], asks: [], leftToAsk: 1, canFinish: false });
  expect(await say(id, v.lines[0]!.id, { later: true })).toEqual([409, '어느 거래처인지 먼저 골라 주세요.']);
  expect(await problem(id, 'supplier', await s.supplier('가나상사'))).toEqual(FINE);
  v = await view(id);
  expect(v.problems).toEqual([]);
  // An l and a 1 look the same on a photo.
  expect(v.lines.map((l) => [l.code, l.product?.name, l.state])).toEqual([['NS2140', '새우칩', 'check'], ['NS2155', '초코스틱', 'check']]);
});

test('같은 상품인데 코드가 다르면 비슷한 상품을 먼저 권한다. 묶으면 같은 코드의 다른 줄도 알고, 다음 invoice부터는 묻지 않는다', async () => {
  const { chips } = await two();
  const renamed = item('NS9140', 'SHRIMP CHIP (SPICY)', 2, '22.00');
  const id = await put(page([STICKS, renamed, { ...renamed, qty: '1', amount: '22.00' }]));
  let v = await view(id);
  expect(kinds(v)).toEqual(['unknown', 'unknown']);
  expect(v.asks[0]!.like).toMatchObject([{ product: { id: chips }, why: 'code', sizeDiffers: false }]);
  expect(await say(id, v.asks[0]!.lineId!, { bind: chips })).toEqual(FINE);
  v = await view(id);
  expect(v.asks).toEqual([]);
  // The one that was asked about is done. The other one still has to be compared with the goods.
  expect(v.lines.map((l) => [l.product?.name, l.state])).toEqual([['초코스틱', 'check'], ['새우칩', 'ok'], ['새우칩', 'check']]);
  expect(await t.one(`select name, name_en, size, per_box, product_id from supplier_item where code = 'NS9140'`)).toEqual({ name: 'SHRIMP CHIP (SPICY)', name_en: 'SHRIMP CHIP (SPICY)', size: '20/75G', per_box: 20, product_id: chips });
  expect((await t.get('/api/search?q=shrimp chip spicy')).json()).toMatchObject([{ id: chips }]);

  expect(states(await view(await put(page([renamed], { number: 'GT-2' }))))).toEqual(['check']);
});

test('다른 거래처에서 이미 사는 상품이면 이름과 규격으로 권한다. 바코드가 같으면 그것이 먼저다', async () => {
  const { chips } = await two();
  const flakes = await s.add('콘플레이크', 3, { barcode: '036000291452' });
  const id = await put(page([item('770', 'SHRIMP CHIPS (SPICY)', 1, '23.00'), item('771', 'SHRIMP CHIPS SPICY', 1, '23.00', { barcode: '10036000291459' })], { supplier: '다라유통' }));
  await problem(id, 'supplier', await s.supplier('다라유통'));
  const { asks } = await view(id);
  expect(asks[0]!.like).toMatchObject([{ product: { id: chips }, why: 'name' }]);
  expect(asks[1]!.like[0]).toMatchObject({ product: { id: flakes }, why: 'barcode' });
});

test('새 상품으로 추가하면 상품이 생기고 재고는 아직 그대로다', async () => {
  await two();
  const id = await put(page([item('DR5501', 'BARLEY TEA', 2, '17.76', { size: '24/500ML' })]));
  const [ask] = (await view(id)).asks;
  expect(await say(id, ask!.lineId!, { create: { name: '보리차', size: '500ml', perBox: 24, count: 5 } })).toEqual([400, '입력한 내용을 다시 봐 주세요.']);
  expect(await say(id, ask!.lineId!, { create: { name: '보리차', size: '500ml', perBox: 24, barcode: '036000291452' } })).toEqual(FINE);
  const v = await view(id);
  expect(v.lines[0]).toMatchObject({ state: 'ok', product: { name: '보리차', stock: null }, perBox: 24, got: 2 });
  expect((await t.db.query('select 1 from stock_movement where product_id = $1', [v.lines[0]!.product!.id])).rowCount).toBe(0);
  expect((await t.get('/api/scan/036000291452')).json()).toMatchObject({ product: { name: '보리차' } });
});

test('새 상품을 만들면서 고친 1박스 개수가 종이에 적힌 규격보다 먼저다', async () => {
  await two();
  const id = await put(page([item('DR5501', 'BARLEY TEA', 2, '17.76', { size: '24/500ML' })]));
  await say(id, (await view(id)).asks[0]!.lineId!, { create: { name: '보리차', perBox: 12 } });
  expect((await view(id)).lines[0]).toMatchObject({ state: 'ok', perBox: 12, got: 2 });
});

test('소모품, 나중에, 상품이 아닌 줄, 다른 상품으로 다시 묶기', async () => {
  const { chips, sticks } = await two();
  const id = await put(page([item('BG10', 'PLASTIC BAG', 1, '30.00'), item('ZZ10', 'MYSTERY', 1, '10.00'), item('OF 12', 'NO GOODS', 1, '5.00'), CHIPS], { total: '84.00' }));
  const [bag, mystery, noise, known] = (await view(id)).lines.map((l) => l.id);
  await say(id, bag!, { supply: true });
  await say(id, mystery!, { later: true });
  await say(id, noise!, { drop: true });
  let v = await view(id);
  expect(v.lines.map((l) => [l.name, l.state, l.supply])).toEqual([['PLASTIC BAG', 'ok', true], ['MYSTERY', 'later', false], ['SHRIMP CHIPS SPICY', 'check', false]]);
  expect(v).toMatchObject({ problems: [], sum: 840_000 });
  await say(id, noise!, { again: true });
  await say(id, mystery!, { again: true });
  expect(kinds(await view(id))).toEqual(['unknown', 'unknown']);
  // It was read as something we know, and it is something else.
  await say(id, known!, { bind: sticks });
  v = await view(id);
  expect(v.lines.find((l) => l.id === known)).toMatchObject({ product: { id: sticks }, state: 'check' });
  await say(id, known!, { bind: chips });
});

test('박스당 개수, 무게로 파는 것의 개수, 무상, 반품, 크게 바뀐 값을 묻는다', async () => {
  const { chips } = await two();
  const beef = await s.add('소갈비', 3);
  await s.sells(beef, '가나상사', 39_900, { code: 'TF2210', unit: 'lb', perBox: null });
  const tea = await s.add('보리차', 3);
  await s.sells(tea, '가나상사', 100_000, { code: 'DR5501', perBox: null });
  const id = await put(
    page([
      item('DR5501', 'BARLEY TEA', 2, '17.76', { size: null }),
      item('TF2210', 'BEEF SHORT RIB', 12.35, '3.99', { size: null, unit: 'lb' }),
      { ...CHIPS, unitPrice: '0.00', amount: '0.00' },
      { ...STICKS, qty: '-1', amount: '-36.00' },
      { ...CHIPS, unitPrice: '30.00', amount: '60.00' },
    ]),
  );
  let v = await view(id);
  expect(kinds(v)).toEqual(['per_box', 'price_jump', 'lb_count', 'free', 'negative', 'price_jump']);
  const [line1, line2, line3, line4, line5] = v.lines.map((l) => l.id);
  expect(v.asks[0]).toMatchObject({ lineId: line1, suggest: null });
  expect(v.asks[1]).toMatchObject({ lineId: line1, last: 100_000 });
  await say(id, line1!, { answer: 'per_box', value: 24 });
  await say(id, line1!, { answer: 'price_jump', value: true });
  await say(id, line2!, { answer: 'lb_count', value: 4 });
  await say(id, line3!, { answer: 'free', value: false });
  await say(id, line4!, { answer: 'negative', value: true });
  await say(id, line5!, { answer: 'price_jump', value: true });
  v = await view(id);
  expect(v.lines.map((l) => [l.state, l.got, l.lbCount])).toEqual([['ok', 2, null], ['ok', 12.35, 4], ['ok', 0, null], ['ok', -1, null], ['ok', 2, null]]);
  expect(v.lines[0]!.perBox).toBe(24);
  // The beef and the tea were counted today, when they were registered. Nobody knows if that was with these goods.
  expect(v).toMatchObject({ problems: ['counted'], counted: [tea, beef], leftToCheck: 0, leftToAsk: 1 });
  expect(chips).toBe(v.lines[4]!.product!.id);
});

test('발주했는데 invoice에 없는 상품은 missing이다. 이 invoice 뒤에 보낸 발주는 묻지 않는다', async () => {
  const { chipsItem, sticksItem } = await two();
  const [, sticks] = await s.ordered([[chipsItem, 2], [sticksItem, 1]], new Date(t.clock.at - 10 * DAY));
  await s.ordered([[sticksItem, 5]], new Date(t.clock.at));
  const id = await put(page([CHIPS]));
  let v = await view(id);
  expect(v.asks).toMatchObject([{ kind: 'missing', lineId: null, order: { lineId: sticks, product: { name: '초코스틱' }, left: 1, unit: 'box' } }]);
  expect(said(await t.post(`/api/invoices/${id}/missing`, { orderLineIds: [sticks], wait: true }))).toEqual(FINE);
  v = await view(id);
  expect([v.asks, v.leftToAsk]).toEqual([[], 0]);
  expect(await s.coming()).toContain('초코스틱 1/1');
});

test('이미 입고한 invoice면 확인을 시작하지 않는다. 번호를 고치면 풀린다', async () => {
  await two();
  const first = await put(page([CHIPS]));
  await t.db.query(`update invoice set state = 'done', done_at = $1`, [new Date(t.clock.at)]);
  const id = await put(page([CHIPS], { number: 'gt 1' }));
  const v = await view(id);
  expect(v).toMatchObject({ problems: ['duplicate'], duplicate: { id: first }, asks: [], canFinish: false });
  expect(await say(id, v.lines[0]!.id, { ok: true })).toEqual([409, '이미 입고한 invoice예요.']);
  await problem(id, 'number', 'GT-11');
  expect(await view(id)).toMatchObject({ problems: [], duplicate: null, number: 'GT-11' });
  expect(await say(first, v.lines[0]!.id, { ok: true })).toEqual([409, '이미 입고한 invoice예요.']);
});

test('번호, 날짜, 총액을 못 읽었으면 묻는다. 있을 수 없는 날짜는 안 읽은 것과 같다', async () => {
  await two();
  const id = await put(page([CHIPS], { number: null, date: '2062-12-22', total: null }));
  expect((await view(id)).problems).toEqual(['number', 'date', 'total']);
  expect(await problem(id, 'number', null)).toEqual(FINE);
  expect(await problem(id, 'date', '2026-12-32')).toEqual([400, '입력한 내용을 다시 봐 주세요.']);
  await problem(id, 'date', '2026-12-23');
  await problem(id, 'total', true);
  expect(await view(id)).toMatchObject({ problems: [], number: null, date: '2026-12-23' });
});

test('invoice 날짜 뒤에 센 상품이 있으면 한 번만 묻는다', async () => {
  const { chips } = await two();
  await t.post(`/api/products/${chips}/stock`, { set: 30 });
  const id = await put(page([CHIPS, STICKS]));
  expect(await view(id)).toMatchObject({ problems: ['counted'], counted: [chips], leftToAsk: 1 });
  expect(said(await t.post(`/api/invoices/${id}/problem`, { kind: 'counted', value: false, products: [chips] }))).toEqual(FINE);
  expect(await view(id)).toMatchObject({ problems: [], leftToAsk: 0 });
});

test('다른 휴대폰에서 열어도 확인한 데까지 그대로고, 이어서 할 것이 목록 맨 앞에 있다', async () => {
  await two();
  const id = await put(page([CHIPS, STICKS]));
  await say(id, (await view(id)).lines[0]!.id, { ok: true });
  t.clock.add(DAY);
  const done = await put(page([CHIPS], { number: 'GT-0' }));
  await t.db.query(`update invoice set state = 'done', done_at = $2 where id = $1`, [done, new Date(t.clock.at)]);
  const other = (await t.post('/api/login', { email: 'shop@store.example', password: 'mart-1234' })).json().token;
  const res = await t.as(other).get(`/api/invoices/${id}`);
  expect(res.json().lines.map((l: { state: string }) => l.state)).toEqual(['ok', 'check']);
  expect(await list()).toMatchObject([{ id, state: 'checking', left: 1, supplier: '가나상사', pages: 1 }, { id: done, state: 'done', left: 0 }]);
});

test('한 장만 다시 찍으면 그 장의 줄만 바뀌고, 다른 장의 확인과 고친 번호는 남는다', async () => {
  await two();
  const id = await put(page([CHIPS], { pageNo: 1, pageCount: 2, total: null }), page([{ ...STICKS, qty: null, unsure: ['qty'] }], { pageNo: 2, pageCount: 2, total: '152.00' }));
  await problem(id, 'number', 'GT-77');
  await say(id, (await view(id)).lines[0]!.id, { ok: true });
  t.reader.will(page([STICKS], { pageNo: 2, pageCount: 2, total: '152.00' }));
  expect(said(await t.put(`/api/invoices/${id}/pages/2`, { photoId: await photo() }))).toEqual(FINE);
  await t.app.reading.idle();
  const v = await view(id);
  expect(v).toMatchObject({ state: 'checking', number: 'GT-77', problems: [], pages: [{ n: 1 }, { n: 2 }] });
  expect(v.lines.map((l) => [l.code, l.state])).toEqual([['NS2140', 'ok'], ['NS2155', 'check']]);
});

test('빠진 장이 있으면 알려주고, 그 장을 더하면 이어서 확인한다. 두 번 찍은 장은 뺀다', async () => {
  await two();
  const id = await put(page([STICKS], { pageNo: 2, pageCount: 2, total: '152.00' }));
  expect(await view(id)).toMatchObject({ problems: ['pages'], missingPages: [1] });
  t.reader.will(page([CHIPS], { pageNo: 1, pageCount: 2, total: null }));
  await t.put(`/api/invoices/${id}/pages/2`, { photoId: await photo() });
  await t.app.reading.idle();
  // Page 1 of the paper comes first, although its photo came last.
  expect((await view(id)).lines.map((l) => [l.page, l.code])).toEqual([[2, 'NS2140'], [1, 'NS2155']]);
  expect((await view(id)).problems).toEqual([]);

  t.reader.will(page([CHIPS], { pageNo: 1, pageCount: 2, total: null }));
  await t.put(`/api/invoices/${id}/pages/3`, { photoId: await photo() });
  await t.app.reading.idle();
  expect(await view(id)).toMatchObject({ problems: ['twice'], twice: { n: 3, like: 2 } });
  expect(said(await t.del(`/api/invoices/${id}/pages/3`))).toEqual(FINE);
  expect(await view(id)).toMatchObject({ problems: [], pages: [{ n: 1 }, { n: 2 }], lines: [{}, {}] });
  expect(said(await t.put(`/api/invoices/${id}/pages/9`, { photoId: await photo() }))).toEqual([404, '없는 장이에요.']);
});

test('읽을 때 빠진 줄은 손으로 넣는다', async () => {
  await two();
  const id = await put(page([CHIPS], { total: '152.00' }));
  expect((await view(id)).problems).toEqual(['total']);
  expect(said(await t.post(`/api/invoices/${id}/lines`, { code: 'ns2155', name: 'CHOCO', qty: 3, unit: 'box', unitPrice: 360_000 }))).toEqual(FINE);
  expect(await view(id)).toMatchObject({ problems: [], lines: [{}, { product: { name: '초코스틱' }, state: 'check', amount: 1_080_000, area: null }] });
});

test('단위를 못 읽었어도 늘 사던 단위의 값과 비슷하면 그 단위다. 값은 낱개인데 박스라고 읽혔으면 묻는다', async () => {
  const { sticks } = await two();
  await s.sells(sticks, '가나상사', 11_000, { code: 'NS2156', unit: 'each' });
  const id = await put(page([{ ...CHIPS, unit: null, unsure: ['unit'] }, item('NS2156', 'CHOCO STICK', 10, '1.10', { size: null })]));
  const v = await view(id);
  expect(v.lines.map((l) => [l.unit, l.state])).toEqual([['box', 'check'], ['box', 'ask']]);
  expect(v.asks).toMatchObject([{ kind: 'unsure', parts: ['unit'] }]);
  await say(id, v.lines[1]!.id, { fix: { unit: 'each' } });
  expect((await view(id)).lines[1]).toMatchObject({ unit: 'each', state: 'ok', got: 10 });
});

test('단가만 못 읽었는데 지난번 단가가 수량과 금액에 꼭 맞으면 그 단가다. 안 맞으면 나온 값을 권한다', async () => {
  await two();
  const id = await put(page([{ ...CHIPS, unitPrice: null, unsure: ['unitPrice'] }, { ...STICKS, unitPrice: null, amount: '111.00', unsure: ['unitPrice'] }]));
  const v = await view(id);
  expect(v.lines.map((l) => [l.unitPrice, l.state])).toEqual([[220_000, 'check'], [null, 'ask']]);
  expect(v.asks).toMatchObject([{ kind: 'unsure', parts: ['unitPrice'], suggest: 370_000, last: 360_000 }]);
});

test('품절이라고 잘못 읽은 줄은 고칠 수 있다', async () => {
  await two();
  const id = await put(page([CHIPS, { ...STICKS, qty: null, unitPrice: null, amount: null, out: true }]));
  let v = await view(id);
  expect(states(v)).toEqual(['check', 'out']);
  await say(id, v.lines[1]!.id, { fix: { out: false } });
  v = await view(id);
  expect(v.asks).toMatchObject([{ kind: 'unsure', parts: ['qty', 'unitPrice', 'amount'] }]);
});

test('처음 보는 바코드를 스캔했을 때 최근 60일 invoice에 같은 바코드가 있으면 이름, 거래처, 개당 가격, 개수가 같이 온다', async () => {
  const { chips } = await two();
  const id = await put(page([{ ...CHIPS, barcode: '036000291452' }]));
  const scan = async (raw = '036000291452'): Promise<Extract<ScanResult, { product: null }>> => (await t.get(`/api/scan/${raw}`)).json();
  const lineId = (await view(id)).lines[0]!.id;
  expect(await scan()).toMatchObject({ product: null, suggest: { id: chips }, fromInvoice: { lineId, name: 'SHRIMP CHIPS SPICY', size: '20/75G', supplier: '가나상사', eachPrice: 11_000, count: 40 } });
  expect((await scan('4901234567894')).fromInvoice).toBeNull();
  t.clock.add(61 * DAY);
  expect((await scan()).fromInvoice).toBeNull();
  t.clock.add(-61 * DAY);
});

test('지우면 줄과 그림이 모두 없어진다. 입고한 것은 지울 수 없다', async () => {
  await two();
  const id = await put(page([CHIPS]));
  expect(said(await t.del(`/api/invoices/${id}`))).toEqual(FINE);
  expect((await t.get(`/api/invoices/${id}`)).statusCode).toBe(404);
  expect((await t.db.query('select 1 from file union all select 1 from invoice_line')).rowCount).toBe(0);
  const done = await put(page([CHIPS]));
  await t.db.query(`update invoice set state = 'done', done_at = $1`, [new Date(t.clock.at)]);
  expect(said(await t.del(`/api/invoices/${done}`))).toEqual([409, '입고를 먼저 취소해 주세요.']);
});

test('올리고 쓰지 않은 파일은 하루 뒤에 없어지고, 쓰는 파일은 남는다', async () => {
  const chips = await s.add('새우칩');
  await two();
  const id = await put(page([CHIPS]));
  const shown = await photo();
  await t.db.query('update product set photo_id = $2 where id = $1', [chips, shown]);
  const unused = await photo();
  const now = (ms: number) => clearOldFiles(t.db, new Date(t.clock.at + ms));
  const there = async () => (await t.db.query<{ id: string }>('select id from file')).rows.map((r) => r.id);
  await now(DAY - 60_000);
  expect(await there()).toContain(unused);
  await now(DAY + 60_000);
  expect(await there()).not.toContain(unused);
  expect(await there()).toEqual(expect.arrayContaining([shown, (await view(id)).pages[0]!.fileId]));
});

test('없는 사진, 빈 묶음, 없는 invoice', async () => {
  expect(said(await t.post('/api/invoices', { photoIds: ['5f0c6c0e-0000-4000-8000-000000000000'] }))).toEqual([404, '사진을 다시 올려 주세요.']);
  expect((await t.post('/api/invoices', { photoIds: [] })).statusCode).toBe(400);
  expect((await t.post('/api/invoices', {})).statusCode).toBe(400);
  expect(said(await t.get('/api/invoices/nothing'))).toEqual([404, '없는 invoice예요.']);
});

test('번호가 다르거나 없어도 거래처, 날짜, 합계가 이미 입고한 것과 같으면 같은 invoice인지 묻는다', async () => {
  await two();
  const finish = async (id: string) => t.db.query(`update invoice set state = 'done', done_at = $2 where id = $1`, [id, new Date(t.clock.at)]);
  const first = await put(page([CHIPS], { number: null }));
  await finish(first);
  const id = await put(page([CHIPS], { number: null }));
  const v = await view(id);
  expect(v).toMatchObject({ problems: ['duplicate'], duplicate: { id: first, sure: false }, asks: [], canFinish: false });
  expect(await say(id, v.lines[0]!.id, { ok: true })).toEqual([409, '이미 입고한 invoice인지 먼저 정해 주세요.']);
  expect(await problem(id, 'duplicate', first)).toEqual(FINE);
  expect(await view(id)).toMatchObject({ problems: ['number'], duplicate: null });
  // The answer was about that one invoice.
  const other = await put(page([CHIPS], { number: 'GT-9' }));
  await problem(other, 'duplicate', first);
  await finish(other);
  expect(await view(id)).toMatchObject({ problems: ['duplicate'], duplicate: { id: other, sure: false } });

  // The same goods for the same money on another day are another delivery.
  expect(await view(await put(page([CHIPS], { number: 'GT-10', date: '2026-12-23' })))).toMatchObject({ problems: [], duplicate: null });
  // The same number is always the same invoice.
  expect(await view(await put(page([STICKS], { number: 'GT-9' })))).toMatchObject({ problems: ['duplicate'], duplicate: { id: other, sure: true } });
});

test('읽은 것을 적다가 잘못되면 읽는 중에 멈춰 있지 않고 failed가 된다', async () => {
  await two();
  const id = await put(page([{ ...CHIPS, unit: 'bag' as never }]));
  expect(await view(id)).toMatchObject({ state: 'failed', error: '읽다가 잘못됐어요. 다시 읽거나 다시 찍어 주세요.' });
  t.reader.will(page([CHIPS]));
  await t.post(`/api/invoices/${id}/read`);
  await t.app.reading.idle();
  expect((await view(id)).state).toBe('checking');
});

test('읽는 동안 데이터베이스가 잠깐 끊겨도 읽는 중에 멈춰 있지 않는다', async () => {
  await two();
  const release = t.reader.hold();
  t.reader.will(page([CHIPS]));
  const asked = t.reader.asked.length;
  const { id } = (await t.post('/api/invoices', { photoIds: [await photo()] })).json();
  await vi.waitFor(() => expect(t.reader.asked.length).toBe(asked + 1));
  const query = t.db.query.bind(t.db);
  const broken = vi.spyOn(t.db, 'query').mockImplementation((async () => {
    throw new Error('connection lost');
  }) as never);
  const connect = vi.spyOn(t.db, 'connect').mockImplementation((async () => {
    throw new Error('connection lost');
  }) as never);
  release();
  await new Promise((resolve) => setTimeout(resolve, 100));
  broken.mockRestore();
  connect.mockRestore();
  expect((await query('select state from invoice where id = $1', [id])).rows).toEqual([{ state: 'reading' }]);
  await t.app.reading.idle();
  expect((await view(id)).state).toBe('failed');
});

test('있을 수 없이 큰 숫자는 못 읽은 것이다', async () => {
  await two();
  const id = await put(page([{ ...CHIPS, qty: '99999999', amount: '99999999999999999.00' }], { total: '99999999999999999.00' }));
  expect(await view(id)).toMatchObject({ state: 'checking', total: null, lines: [{ qty: null, amount: null }], asks: [{ kind: 'unsure', parts: ['qty', 'amount'] }] });
});

test('다시 찍으면 빠진 장은 다시 묻고, 손으로 넣은 줄은 남는다', async () => {
  await two();
  const id = await put(page([CHIPS], { pageNo: 1, pageCount: 3, total: null }), page([STICKS], { pageNo: 2, pageCount: 3, total: '900.00' }));
  await problem(id, 'pages', true);
  await t.post(`/api/invoices/${id}/lines`, { name: 'TOFU', qty: 1, unit: 'box', unitPrice: 100_000 });
  expect((await view(id)).problems).toEqual([]);

  t.reader.will(page([{ ...STICKS, qty: '9', amount: '324.00' }], { pageNo: 2, pageCount: 3, total: '900.00' }));
  await t.put(`/api/invoices/${id}/pages/2`, { photoId: await photo() });
  await t.app.reading.idle();
  expect(await view(id)).toMatchObject({ problems: ['pages'], lines: [{ code: 'NS2140' }, { code: 'NS2155', qty: 9 }, { name: 'TOFU' }] });

  // Typed lines are about the paper as a whole, also when the page they came with is taken out.
  await t.del(`/api/invoices/${id}/pages/2`);
  await t.app.reading.idle();
  expect((await view(id)).lines).toMatchObject([{ code: 'NS2140' }, { name: 'TOFU', page: 1 }]);
});

test('합계를 그냥 두겠다고 한 뒤에 줄이 늘거나 다시 찍으면 합계를 다시 묻는다', async () => {
  await two();
  const id = await put(page([CHIPS, STICKS], { total: '900.00' }));
  const [chips] = (await view(id)).lines.map((l) => l.id);
  await say(id, chips!, { drop: true });
  await problem(id, 'total', true);
  await say(id, chips!, { again: true });
  expect((await view(id)).problems).toEqual(['total']);
  await problem(id, 'total', true);
  await t.post(`/api/invoices/${id}/lines`, { name: 'TOFU', qty: 1, unit: 'box', unitPrice: 100_000 });
  expect((await view(id)).problems).toEqual(['total']);
  await problem(id, 'total', true);
  t.reader.will(page([CHIPS], { total: '900.00' }));
  await t.put(`/api/invoices/${id}/pages/1`, { photoId: await photo() });
  await t.app.reading.idle();
  expect((await view(id)).problems).toEqual(['total']);
});

test('같은 장을 두 번 찍은 것 같으면 합계보다 먼저 묻는다', async () => {
  await two();
  const more = [item('JM0310', 'HOT NOODLE BOWL', 1, '19.20'), item('JM0311', 'MILD NOODLE BOWL', 1, '19.20')];
  const id = await put(page([CHIPS, STICKS, ...more], { total: '190.40' }), page([CHIPS, STICKS, more[0]!], { total: '190.40' }));
  expect(await view(id)).toMatchObject({ problems: ['twice'], twice: { n: 2, like: 1 } });
  expect(await problem(id, 'twice', true)).toEqual(FINE);
  expect(await view(id)).toMatchObject({ problems: ['total'], twice: null });
  // One product that is on two pages does not make them the same.
  expect(await view(await put(page([CHIPS, STICKS, ...more], { number: 'GT-2', total: '234.40' }), page([CHIPS], { number: 'GT-2', total: '234.40' })))).toMatchObject({ problems: [], twice: null });
  expect(await view(await put(page([CHIPS], { number: 'GT-3', pageNo: 1, pageCount: 2, total: '88.00' }), page([CHIPS], { number: 'GT-3', pageNo: 2, pageCount: 2, total: '88.00' })))).toMatchObject({ problems: [], twice: null });
});
