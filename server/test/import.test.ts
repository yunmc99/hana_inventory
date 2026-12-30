import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Category, ProductDetail, ProductRow } from '@hana/core';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { importWorkbook } from '../src/import/load';
import { readWorkbook } from '../src/import/read-workbook';
import { testApp, type TestApp } from './helpers';

let t: TestApp;
let dir: string;
beforeAll(async () => {
  t = await testApp();
  dir = await mkdtemp(join(tmpdir(), 'hana-'));
});
beforeEach(() => t.db.query('truncate product, supplier, group_suggestion cascade'));
afterAll(async () => {
  await t.close();
  await rm(dir, { recursive: true });
});

interface Line {
  supplier?: string;
  code?: string | number | null;
  keep?: string;
  en?: string;
  ko?: string | null;
  size?: string;
  unit?: string | null;
  price?: number | null;
  each?: number | null;
  date?: Date | null;
  gtin?: string | null;
}
const DAY = new Date('2026-10-17T00:00:00Z');

async function sheet(lines: Line[], groups: [string, string, string, string | number][] = [], drop = ''): Promise<string> {
  const wb = new ExcelJS.Workbook();
  const all = wb.addWorksheet('전체 품목');
  const heads = ['번호', '거래처', '거래처 상품코드', '보관', '원본 영문 품명', '원본 한글 품명', '규격·입수량', '발주단위', '발주 단가 (USD)', 'EA Price 원문 (USD)', '최근 구매/인보이스일', '원본 주문 상태', 'GTIN 정규화 (14자리)'];
  all.addRow(['제목 줄']);
  all.addRow([]);
  all.addRow([null, ...heads.filter((h) => h !== drop)]);
  lines.forEach((l, i) =>
    all.addRow([null, i + 1, l.supplier ?? '가나상사', l.code === undefined ? `C-${i + 1}` : l.code, l.keep ?? '상온', l.en ?? '', l.ko === undefined ? `상품 ${i + 1}` : l.ko, l.size ?? '20/75G', l.unit === undefined ? 'CS' : l.unit, l.price === undefined ? 22 : l.price, l.each ?? null, l.date === undefined ? DAY : l.date, '유상 구매', l.gtin ?? null]),
  );
  const same = wb.addWorksheet('중복 품목 비교');
  same.addRow([null, '묶음 ID', '일치 판정', '비교 품목', '거래처', '거래처 상품코드']);
  for (const [id, verdict, supplier, code] of groups) same.addRow([null, id, verdict, '', supplier, code]);
  const path = join(dir, `${Math.random()}.xlsx`);
  await wb.xlsx.writeFile(path);
  return path;
}
const run = async (path: string, dry = false) => importWorkbook(t.db, await readWorkbook(path), new Date(t.clock.at), dry);
const products = async (): Promise<ProductRow[]> => (await t.get('/api/products?sort=name')).json();
const byName = async (name: string): Promise<ProductDetail> => {
  const row = (await products()).find((p) => p.name === name);
  expect(row, name).toBeDefined();
  return (await t.get(`/api/products/${row!.id}`)).json();
};
const count = async (table: string) => (await t.one<{ n: number }>(`select count(*)::int as n from ${table}`)).n;

test('한 줄에서 상품, 거래처, 거래처 상품, 가격 기록이 하나씩 생긴다', async () => {
  const report = await run(await sheet([{ code: ' g 10 ', ko: '농심)새우깡 20/75g', en: 'NS)Shrimp Cracker', size: '20/75G', price: 22, each: 1.1, gtin: '00036000291452' }]));
  expect(report).toMatchObject({ rows: 1, products: 1, items: 1, prices: 1, noCategory: [], skipped: [] });
  const p = await byName('농심 새우깡');
  expect(p).toMatchObject({ size: '75g', stock: null, perBox: 20, sub: '스낵', art: 'snack', price: null, barcodes: ['00036000291452'] });
  expect(p.items).toEqual([
    {
      id: expect.any(String),
      supplierId: expect.any(String),
      supplier: '가나상사',
      code: 'g 10',
      name: '농심)새우깡 20/75g',
      size: '20/75G',
      perBox: 20,
      stopped: false,
      last: { unit: 'box', unitPrice: 220000, eachPrice: 11000, date: '2026-10-17' },
    },
  ]);
  expect((await t.get('/api/search?q=shrimp')).json()).toHaveLength(1);
});

test('발주단위를 박스, 낱개, 파운드로 읽는다', async () => {
  const units = { box: ['CS', 'Case', 'CASE', 'BOX', 'BX', 'Box', 'Bag', null], each: ['EA', 'EACH'], lb: ['LB', 'Pound'] };
  const lines = Object.entries(units).flatMap(([want, all]) => all.map((unit) => ({ unit, ko: `${want} ${unit}` })));
  const report = await run(await sheet(lines));
  expect(report.noUnit).toEqual([8 + 3]);
  for (const { ko } of lines) expect((await byName(ko)).items[0]!.last!.unit, ko).toBe(ko.split(' ')[0]);
});

test('무게로 사는 상품의 1파운드 값은 개당 값이 되지 않는다', async () => {
  await run(await sheet([{ ko: '배추', unit: 'LB', price: 1.25, each: 1.25 }]));
  expect((await byName('배추')).items[0]!.last).toMatchObject({ unit: 'lb', unitPrice: 12500, eachPrice: null });
});

test('모르는 단위나 이름 없는 줄은 건너뛰고 이유를 알린다', async () => {
  const report = await run(await sheet([{ unit: 'PALLET' }, { ko: null, en: '' }, { ko: null, en: 'Shrimp Cracker' }]));
  expect(report.skipped).toEqual([
    { row: 4, reason: '모르는 발주단위: PALLET' },
    { row: 5, reason: '이름이 없음' },
  ]);
  expect((await products()).map((p) => p.name)).toEqual(['Shrimp Cracker']);
});

test('단가가 없으면 가격 기록이 없고, 날짜만 없으면 날짜를 모르는 가격이 된다', async () => {
  await run(await sheet([{ ko: '가', price: null }, { ko: '나', date: null }]));
  expect((await byName('가')).items[0]!.last).toBeNull();
  expect((await byName('나')).items[0]!.last).toMatchObject({ unitPrice: 220000, date: null });
  expect((await byName('나')).history).toEqual([expect.objectContaining({ date: null, kind: 'import' })]);
});

test('바코드가 같고 "동일 GTIN"이면 저절로 한 상품이 되고, 나머지 묶음은 사람에게 묻는다', async () => {
  const path = await sheet(
    [
      { code: 1, ko: '찌개두부', gtin: '00036000291452' },
      { supplier: '다라유통', code: 'D 77', ko: '두부 찌개용', gtin: '00036000291452' },
      { code: 2, ko: '신라면 멀티', size: '4/4/120G' },
      { supplier: '다라유통', code: 'D 78', ko: '신라면 (4P)', size: '4X4X4.2 OZ' },
    ],
    [
      ['DUP-1', '동일 GTIN', '가나상사', 1],
      ['DUP-1', '동일 GTIN', '다라유통', 'D77'],
      ['DUP-2', '품명·규격 후보', '가나상사', 2],
      ['DUP-2', '품명·규격 후보', '다라유통', 'D 78'],
    ],
  );
  expect(await run(path)).toMatchObject({ products: 3, items: 4, joined: 1, groups: 1 });
  expect((await byName('찌개두부')).items.map((i) => i.supplier)).toEqual(['가나상사', '다라유통']);
  const groups = (await t.get('/api/setup/groups')).json();
  expect(groups).toHaveLength(1);
  expect(groups[0].rows.map((r: { name: string; differs: boolean }) => [r.name, r.differs])).toEqual([
    ['신라면 멀티', false],
    ['신라면 (4P)', false],
  ]);
});

test('바코드가 같아도 "동일 GTIN"이 아니면 합치지 않고 묻는다', async () => {
  const report = await run(await sheet([{ ko: '세카 쌀 2026', gtin: '00036000291452' }, { ko: '세카 쌀 2025', gtin: '00036000291452' }]));
  expect(report).toMatchObject({ products: 2, joined: 0, groups: 1, sharedBarcodes: [] });
  expect((await byName('세카 쌀 2026')).barcodes).toEqual(['00036000291452']);
  expect((await byName('세카 쌀 2025')).barcodes).toEqual([]);
});

test('바코드가 같은데 이름이 전혀 다르면 어느 쪽에도 바코드를 안 붙이고 알린다', async () => {
  const report = await run(await sheet([{ ko: '커피 모카 박스', gtin: '00036000291452' }, { ko: '꿀 생강차', gtin: '00036000291452' }]));
  expect(report).toMatchObject({ products: 2, groups: 0, sharedBarcodes: [{ barcode: '00036000291452', names: ['커피 모카 박스', '꿀 생강차'] }] });
  expect(await count('barcode')).toBe(0);
});

test('냉동은 카테고리를 고를 때 쓰이고, 못 정한 상품은 카테고리 없이 들어온다', async () => {
  const report = await run(await sheet([{ ko: '이름 모를 것', keep: '냉동 (*F*)' }, { ko: '알 수 없음', keep: '상온' }]));
  expect(report.noCategory).toEqual(['알 수 없음']);
  const frozen = (await t.get('/api/categories')).json().find((c: Category) => c.name === '냉동식품');
  expect((await byName('이름 모를 것')).categoryId).toBe(frozen.id);
});

test('재고는 모두 미확인', async () => {
  await run(await sheet([{}, {}]));
  expect((await products()).map((p) => p.stock)).toEqual([null, null]);
  expect(await count('stock_movement')).toBe(0);
});

test('두 번 돌려도 줄이 늘지 않고, 사람이 고친 이름과 카테고리와 묶기는 그대로', async () => {
  const path = await sheet(
    [{ code: 'A', ko: '새우깡' }, { code: null, ko: '코드 없는 것' }, { supplier: '다라유통', code: 'B', ko: '새우깡 (S)' }],
    [
      ['DUP-1', '품명·규격 후보', '가나상사', 'A'],
      ['DUP-1', '품명·규격 후보', '다라유통', 'B'],
    ],
  );
  await run(path);
  const [group] = (await t.get('/api/setup/groups')).json();
  const { keepId } = (await t.post(`/api/setup/groups/${group.id}/merge`, { productIds: group.rows.map((r: { productId: string }) => r.productId) })).json();
  await t.patch(`/api/products/${keepId}`, { name: '내가 고친 이름', categoryId: null });
  const tables = ['product', 'supplier', 'supplier_item', 'price_history', 'barcode', 'group_suggestion'];
  const before = await Promise.all(tables.map(count));

  expect(await run(path)).toMatchObject({ rows: 3, products: 0, items: 0, prices: 0, groups: 0, already: 3 });
  expect(await Promise.all(tables.map(count))).toEqual(before);
  expect(await byName('내가 고친 이름')).toMatchObject({ id: keepId, categoryId: null });
  expect((await t.get('/api/setup/groups')).json()).toEqual([]);
});

test('새 품목표에 더 최근 가격이 있으면 가격만 더해진다', async () => {
  await run(await sheet([{ code: 'A', ko: '새우깡', price: 22 }]));
  const report = await run(await sheet([{ code: 'a', ko: '다른 이름', price: 24, date: new Date('2026-11-20T00:00:00Z') }]));
  expect(report).toMatchObject({ products: 0, items: 0, prices: 1, already: 1 });
  expect((await byName('새우깡')).items[0]!.last).toMatchObject({ unitPrice: 240000, date: '2026-11-20' });
});

test('--dry는 데이터베이스를 바꾸지 않는다', async () => {
  const report = await run(await sheet([{}, {}]), true);
  expect(report).toMatchObject({ rows: 2, products: 2 });
  expect(await count('product')).toBe(0);
  expect(await count('supplier')).toBe(0);
});

test('필요한 칸이 없으면 어떤 칸인지 말하고 멈춘다', async () => {
  await expect(run(await sheet([{}], [], '발주단위'))).rejects.toThrow('"전체 품목" 시트에 "발주단위" 칸이 없습니다.');
});
