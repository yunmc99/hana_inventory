import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { testApp, type TestApp } from './helpers';
import { shop } from './shop';

let t: TestApp;
let s: ReturnType<typeof shop>;
beforeAll(async () => {
  t = await testApp();
  s = shop(t);
});
beforeEach(() => t.db.query('truncate product, supplier cascade'));
afterAll(() => t.close());

test('재고 5는 부족, 6은 아님, 미확인은 아님, 판매 중지는 아님', async () => {
  await s.add('다섯', 5);
  await s.add('여섯', 6);
  await s.add('안 센 것', null);
  await t.post(`/api/products/${await s.add('중지', 1)}/stop`);
  expect(await s.low()).toEqual(['다섯']);
});

test('적은 것부터, 같으면 이름순', async () => {
  await s.add('다', 2);
  await s.add('나', 2);
  await s.add('가', 4);
  await s.add('라', 0);
  expect(await s.low()).toEqual(['라', '나', '다', '가']);
});

test('기본 고르기는 가장 싼 거래처와 1박스, 살 곳이 없으면 null', async () => {
  const [a, b] = [await s.add('새우칩', 1), await s.add('감자칩', 2)];
  await s.sells(a, '가나상사', 220_000);
  const cheap = await s.sells(a, '다라유통', 210_000);
  await s.sells(a, '마바식품', null);
  const [first, second] = (await s.dashboard()).low;
  expect(first!.offers.map((o) => [o.item.supplier, o.best])).toEqual([
    ['다라유통', true],
    ['가나상사', false],
    ['마바식품', false],
  ]);
  expect(first!.pick).toEqual({ supplierItemId: cheap, qty: 1, unit: 'box' });
  expect(second).toMatchObject({ id: b, offers: [], pick: null, lastOut: false });
});

test('가격을 아무도 모르는 상품도 고를 수 있다', async () => {
  const only = await s.sells(await s.add('새우칩', 1), '가나상사', null);
  expect((await s.dashboard()).low[0]!.pick).toEqual({ supplierItemId: only, qty: 1, unit: 'box' });
});

test('열린 발주가 있으면 low에서 빠지고 coming에 나온다', async () => {
  const a = await s.add('새우칩', 1, { size: '75g' });
  await s.add('감자칩', 2);
  const [line] = await s.ordered([[await s.sells(a, '가나상사', 220_000), 2]]);
  const { low, coming } = await s.dashboard();
  expect(low.map((p) => p.name)).toEqual(['감자칩']);
  expect(coming).toHaveLength(1);
  expect(coming[0]).toMatchObject({ supplier: '가나상사', days: 0, sentAt: new Date(t.clock.at).toISOString() });
  expect(coming[0]!.lines).toEqual([{ lineId: line, productId: a, name: '새우칩', size: '75g', art: 'bag', photoId: null, perBox: 20, qty: 2, left: 2, unit: 'box', countedAt: null }]);
});

test('아직 못 보낸 발주는 오는 중이 아니다', async () => {
  await s.ordered([[await s.sells(await s.add('새우칩', 1), '가나상사', 220_000), 2]]);
  await t.db.query(`update purchase_order set state = 'failed', sent_at = null`);
  expect(await s.low()).toEqual(['새우칩']);
  expect(await s.coming()).toEqual([]);
});

test('그 발주 줄이 out이 되면 low에 lastOut true로 돌아오고, 다시 시키면 사라진다', async () => {
  const item = await s.sells(await s.add('새우칩', 1), '가나상사', 220_000);
  const [line] = await s.ordered([[item, 2]]);
  await t.db.query(`update order_line set state = 'out' where id = $1`, [line]);
  expect((await s.dashboard()).low[0]).toMatchObject({ name: '새우칩', lastOut: true });
  expect(await s.coming()).toEqual([]);
  t.clock.add(1000);
  const [again] = await s.ordered([[item, 1]]);
  expect(await s.low()).toEqual([]);
  await t.db.query(`update order_line set state = 'closed' where id = $1`, [again]);
  expect((await s.dashboard()).low[0]).toMatchObject({ lastOut: false });
});

test('재고가 5개를 넘어도 안 온 발주는 coming에 남는다', async () => {
  const a = await s.add('새우칩', 1);
  await s.ordered([[await s.sells(a, '가나상사', 220_000), 2]]);
  await t.post(`/api/products/${a}/stock`, { set: 100 });
  expect(await s.low()).toEqual([]);
  expect(await s.coming()).toEqual(['새우칩 2/2']);
});

test('coming의 days는 매장 시간대의 날짜로 센다 (어제 밤 11시 → 1)', async () => {
  // 15:00 UTC is 8 in the morning in Denver. 06:30 UTC the same day was 23:30 the evening before.
  const item = await s.sells(await s.add('새우칩', 1), '가나상사', 220_000);
  const day = new Date(t.clock.at).toISOString().slice(0, 10);
  await s.ordered([[item, 1]], new Date(`${day}T06:30:00Z`));
  await s.ordered([[item, 1]], new Date(`${day}T07:30:00Z`));
  expect((await s.dashboard()).coming.map((o) => o.days)).toEqual([0, 1]);
});

test('상품을 묶으면 오는 중인 발주도 남긴 상품으로 간다', async () => {
  const [a, b] = [await s.add('새우칩', 1), await s.add('새우칩 봉지', 2)];
  await s.ordered([[await s.sells(b, '가나상사', 220_000), 2]]);
  expect(await s.low()).toEqual(['새우칩']);
  const group = await t.one<{ id: string }>('insert into group_suggestion (product_ids, sort) values ($1, 0) returning id', [[a, b]]);
  const merged = await t.post(`/api/setup/groups/${group.id}/merge`, { productIds: [a, b] });
  expect(merged.statusCode, merged.body).toBe(200);
  expect(await s.low()).toEqual([]);
  expect((await s.dashboard()).coming[0]!.lines[0]).toMatchObject({ productId: a, name: '새우칩' });
});
