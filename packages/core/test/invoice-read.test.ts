import { expect, test } from 'vitest';
import { type KnownSupplier, mergePages, type ReadPage, readPage, straighten, type Word } from '../src';

/** Words as they lie on a sheet 2,600 wide that sinks and bends to the right. */
function bent(rows: string[][], columns: number[], { sink = 0, curve = 0, gap = 44, top = 300 } = {}): Word[] {
  const drop = (x: number, y: number) => (sink * x) / 2600 + (curve + y * 0.01) * Math.sin((Math.PI * x) / 2600);
  return rows.flatMap((cells, r) =>
    cells.flatMap((t, c) => {
      if (!t) return [];
      const [w, y] = [t.length * 16, top + r * gap];
      const x = columns[c]! + w / 2;
      return [{ t, x, y: y + drop(x, y), w, h: 30, tilt: Math.atan(drop(x + 0.5, y) - drop(x - 0.5, y)), sure: 0.95 }];
    }),
  );
}

test('straighten: 오른쪽이 가라앉고 가운데가 휜 종이에서도 같은 줄은 같은 줄이다', () => {
  const rows = Array.from({ length: 30 }, (_, i) => [`NS21${10 + i}`, `${i + 1}`, 'SHRIMP CHIPS SPICY', '20/75G', `${(i + 1) * 22}.00`, `88010430156${10 + i}`]);
  const flat = straighten(bent(rows, [100, 420, 600, 1300, 1800, 2200], { sink: 90, curve: 45 }));
  rows.forEach((_, n) => {
    const own = flat.slice(n * 6, n * 6 + 6).map((w) => w.row);
    expect(Math.max(...own) - Math.min(...own)).toBeLessThan(44 / 3);
  });
});

test('종이 왼쪽이 말려서 코드가 옆 줄 높이까지 가도 제 줄의 가격을 찾는다', () => {
  const many = Array.from({ length: 20 }, (_, i) => [`${i + 1}`, `NS30${10 + i}`, `${(i % 4) + 1}`, 'CS', '20/75G', 'SHRIMP CHIPS SPICY', `${20 + i}.00`, `${((i % 4) + 1) * (20 + i)}.00`, '']);
  const words = sheet(many, { sink: 0, curve: 0, gap: 60 }).map((w) => ({ ...w, y: w.x < 1000 ? w.y + ((w.y - 500) / 1200) ** 2 * 45 * ((1000 - w.x) / 750) : w.y }));
  // Also when it is the first invoice of a company.
  for (const suppliers of [[{ ...GANA, codes: many.map((row) => row[1]!) }], []]) {
    expect(items(read(words, suppliers)).map((l) => [l.code, l.unitPrice, l.amount])).toEqual(many.map((row) => [row[1], row[6], row[7]]));
  }
});

test('straighten: 글자가 몇 개뿐이면 있는 그대로 둔다', () => {
  expect(straighten([])).toEqual([]);
  const [word] = straighten([{ t: 'A', x: 10, y: 20, w: 12, h: 10, tilt: 0, sure: 1 }]);
  expect(word!.row).toBe(20);
});

// ---- A made-up invoice. Columns: line, code, shipped, unit, size, name, price, amount, barcode.

const COLUMNS = [60, 160, 420, 520, 640, 900, 1600, 1850, 2150];
const TITLES = ['', 'ITEM#', 'Qty', 'Unit', 'SIZE', 'DESCRIPTION', 'PRICE', 'AMOUNT', 'UPC Code'];
const GOODS = [
  ['1', 'NS2140', '2', 'CS', '20/75G', 'SHRIMP CHIPS SPICY', '22.00', '44.00', '8801043015653'],
  ['2', 'NS2155', '3', 'CS', '40/47G', 'CHOCO STICK ORIGINAL', '36.00', '108.00', ''],
  ['3', 'JM0310', '1', 'CS', '16/114G', 'HOT NOODLE BOWL', '19.50', '19.50', ''],
  ['4', 'GR7702', '5', 'EA', '320ML', 'SESAME OIL ROASTED', '6.25', '31.25', ''],
  ['5', 'GR7719', '4', 'CS', '15/500ML', 'SOY SAUCE JIN', '41.80', '167.20', ''],
  ['6', 'PK1008', '1', 'CS', '12/8/5G', 'SEAWEED SNACK', '54.00', '54.00', ''],
  ['7', 'DR5501', '2', 'CS', '24/500ML', 'BARLEY TEA', '17.76', '35.52', ''],
];
const HEAD = [
  ['', 'GANA TRADING INC.', '', '', '', '', 'INVOICE', '', ''],
  ['', '100 MARKET ST, DENVER CO 80200', '', '', '', '', 'DATE', 'INVOICE#', 'PAGE'],
  ['', 'TEL:303-555-0100', '', '', '', '', '12/22/2026', 'GT-20418', '1 of 1'],
  [],
];
const FOOT = [
  [],
  ['', '', '', '', '', '', 'SUBTOTAL', '459.47', ''],
  ['', '', '', '', '', '', 'DELIVERY', '15.00', ''],
  ['', '', '', '', '', '', 'TOTAL', '474.47', ''],
];
const GANA: KnownSupplier = { id: 'gana', name: '가나상사', codes: ['NS2140', 'NS2155', 'JM0310', 'GR7702', 'GR7719', 'PK1008', 'DR5501', 'XX9999'], layout: null };
const DARA: KnownSupplier = { id: 'dara', name: '다라유통', codes: ['10203', '10204'], layout: null };
const SIZE = { width: 2600, height: 3400 };

type Look = { titles?: string[]; head?: string[][]; foot?: string[][]; columns?: number[]; sink?: number; curve?: number; gap?: number };
const sheet = (goods: string[][], { titles = TITLES, head = HEAD, foot = FOOT, columns = COLUMNS, ...bend }: Look = {}) =>
  bent([...head, titles, ...goods, ...foot], columns, { sink: 40, curve: 20, ...bend });
const read = (words: Word[], suppliers = [GANA, DARA]) => readPage(words, SIZE, suppliers);
const items = (page: ReadPage) => page.lines.filter((l) => l.kind === 'item');
const change = (n: number, cells: Record<number, string>) => GOODS.map((row, i) => (i === n ? row.map((t, c) => cells[c] ?? t) : row));

test('아는 상품코드가 있는 줄에서 수량, 단위, 단가, 금액을 읽는다', () => {
  const page = read(sheet(GOODS));
  expect(items(page).map((l) => [l.code, l.qty, l.unit, l.unitPrice, l.amount, l.unsure])).toEqual(
    GOODS.map(([, code, qty, unit, , , price, amount]) => [code, qty, unit === 'EA' ? 'each' : 'box', price, amount, []]),
  );
  expect(items(page)[0]).toMatchObject({ name: 'SHRIMP CHIPS SPICY', size: '20/75G', barcode: '8801043015653', out: false });
  expect(page).toMatchObject({ supplierId: 'gana', supplier: null, layout: { n: 2, price: 0, amount: 1 } });
});

test('O와 0, I와 1, S와 5를 헷갈려도 아는 코드면 그 코드다. 둘 중 무엇인지 모르면 묻는다', () => {
  const page = read(sheet(change(0, { 1: 'N52I4O' })));
  expect(items(page)[0]).toMatchObject({ code: 'NS2140', unsure: [] });
  const twins = { ...GANA, codes: [...GANA.codes, 'NS214O'] };
  expect(items(read(sheet(GOODS), [twins]))[0]!.code).toBe('NS2140');
  expect(items(read(sheet(change(0, { 1: 'N52140' })), [twins]))[0]!.unsure).toContain('code');
});

test('아는 코드 뒤에 더 붙은 것이 있으면 다른 코드다. 이름이 붙어 있을 때만 그 코드로 본다', () => {
  const code = (text: string) => items(read(sheet(change(0, { 1: text }))))[0]!.code;
  expect(code('NS2140GN)SHRIMP')).toBe('NS2140');
  expect(code('NS2140-100')).toBe('NS2140-100');
  expect(code('NS2140-RED')).toBe('NS2140-RED');
  // The O of a name is no zero, and a zero is no O.
  expect(code('NS2140-1000')).toBe('NS2140-1000');
});

test('개당 가격 칸이 같이 있어도 단가와 금액은 곱이 맞는 두 칸이다', () => {
  const each = ['1.10', '0.90', '1.22', '6.25', '2.79', '4.50', '0.74'];
  // Printed after the amount, where the barcode was, and before the price.
  const after = read(sheet(GOODS.map((row, i) => [...row.slice(0, 8), each[i]!]), { titles: [...TITLES.slice(0, 8), 'EA Price'] }));
  expect(after.layout).toEqual({ n: 3, price: 0, amount: 1 });
  const before = read(sheet(GOODS.map((row, i) => [...row.slice(0, 6), each[i]!, row[6]!, row[7]!]), { titles: [...TITLES.slice(0, 6), 'EACH', 'PRICE', 'AMOUNT'] }));
  expect(before.layout).toEqual({ n: 3, price: 1, amount: 2 });
  for (const page of [after, before]) expect(items(page).map((l) => [l.qty, l.unitPrice, l.amount])).toEqual(GOODS.map((g) => [g[2], g[6], g[7]]));
});

// ---- A paper that prints quantities as "10.00". Columns: line, code, shipped, unit, name, pack, unit price, total, price of one piece.

const CENTS = [60, 160, 420, 540, 700, 1300, 1600, 1850, 2150];
const CENT_TITLES = ['No', 'ITEM#', 'QTY', 'UOM', 'DESCRIPTION', 'PACK', 'Unit Price', 'TOTAL', 'Unit Pr(EA)'];
const cents = (rows: string[][]) => rows.map(([no, code, qty, unit, , name, price, amount, one]) => [no!, code!, qty!, unit!, name!, '12/ 10 OZ', price!, amount!, one!]);
const WHOLE = cents([
  ['1', 'NS2140', '10.00', 'EA', '', 'SHRIMP CHIPS SPICY', '25.00', '250.00', '25.00'],
  ['2', 'NS2155', '1.00', 'CS', '', 'CHOCO STICK ORIGINAL', '48.00', '48.00', '4.00'],
  ['3', 'JM0310', '1.00', 'CS', '', 'HOT NOODLE BOWL', '60.00', '60.00', '5.00'],
  ['4', 'GR7702', '8.00', 'EA', '', 'SESAME OIL ROASTED', '4.00', '32.00', '4.00'],
]);
const numbers = (page: ReadPage) => items(page).map((l) => [l.qty, l.unitPrice, l.amount, l.unsure]);

test('수량을 10.00처럼 적는 종이에서 수량과 단가를 바꿔 읽지 않는다', () => {
  const right = [['10', '25.00', '250.00', []], ['1', '48.00', '48.00', []], ['1', '60.00', '60.00', []], ['8', '4.00', '32.00', []]];
  // The title of the column says it, also when we remembered it wrong.
  expect(numbers(read(sheet(WHOLE, { columns: CENTS, titles: CENT_TITLES })))).toEqual(right);
  expect(numbers(read(sheet(WHOLE, { columns: CENTS, titles: CENT_TITLES }), [{ ...GANA, layout: { n: 4, price: 0, amount: 2 } }]))).toEqual(right);
  // Without titles: the price is the one next to the amount.
  expect(numbers(read(sheet(WHOLE, { columns: CENTS, titles: [] })))).toEqual(right);
  // Without titles, and the quantity after the price: only prices have cents.
  const turned = WHOLE.map((row, i) => [row[0]!, row[1]!, i ? row[6]! : '25.50', row[3]!, row[4]!, row[5]!, row[2]!, i ? row[7]! : '255.00', '']);
  expect(numbers(read(sheet(turned, { columns: CENTS, titles: [] })))).toEqual([['10', '25.50', '255.00', []], ...right.slice(1)]);
});

test('줄 끝에 "Item out of stock"이라고 적힌 줄은 단가가 있어도 품절이다', () => {
  const gone = ['5', 'GR7719', '1.00', 'CS', 'SOY SAUCE JIN', '15/ 17 OZ', '21.00', 'Item out of stock', ''];
  const look = { columns: CENTS, titles: CENT_TITLES };
  const out = { code: 'GR7719', qty: '1', out: true, unsure: [] };
  expect(items(read(sheet([...WHOLE, gone], look)))[4]).toMatchObject(out);
  // Also on a page of its own, where no line has an amount.
  expect(items(read(sheet([gone, ['6', 'PK1008', ...gone.slice(2)]], look)))).toMatchObject([out, { ...out, code: 'PK1008' }]);
  // The sums can stand between the goods and what is out.
  const sum = (name: string, amount: string) => ['', '', '', '', '', '', name, amount, ''];
  const page = read(sheet([...WHOLE, sum('SUBTOTAL', '390.00'), sum('DELIVERY', '15.00'), sum('TOTAL', '405.00'), [], gone], { ...look, foot: [] }));
  expect(page).toMatchObject({ total: '405.00' });
  expect(page.lines.map((l) => [l.kind, l.code ?? l.name, l.out])).toEqual([...WHOLE.map((row) => ['item', row[1], false]), ['item', 'GR7719', true], ['charge', 'DELIVERY', false]]);
  // Not when the line is paid for.
  expect(items(read(sheet(change(4, { 5: 'SOY SAUCE JIN WAS OUT OF STOCK' }))))[4]).toMatchObject({ qty: '4', amount: '167.20', out: false, unsure: [] });
});

test('수량이 안 읽혔는데 단가와 금액이 같으면 1이다. 다르면 금액 ÷ 단가를 넣어 두고 묻는다', () => {
  expect(items(read(sheet(change(2, { 2: '' }))))[2]).toMatchObject({ qty: '1', unsure: [] });
  // "2.00" for "22.00" would make this 11 boxes, so nobody takes it for granted.
  expect(items(read(sheet(change(1, { 2: '' }))))[1]).toMatchObject({ qty: '3', unsure: ['qty'] });
  expect(items(read(sheet(change(1, { 2: '', 7: '100.00' }))))[1]).toMatchObject({ qty: null, unitPrice: '36.00', amount: '100.00', unsure: ['qty', 'unitPrice', 'amount'] });
});

test('읽은 수량이 금액 ÷ 단가와 다르면 unsure에 qty. 나누어떨어지지도 않으면 셋 다', () => {
  expect(items(read(sheet(change(1, { 7: '100.00' }))))[1]).toMatchObject({ qty: '3', unitPrice: '36.00', amount: '100.00', unsure: ['qty', 'unitPrice', 'amount'] });
  expect(items(read(sheet(change(1, { 2: '8' }))))[1]).toMatchObject({ qty: '8', unitPrice: '36.00', amount: '108.00', unsure: ['qty'] });
});

test('돈이 하나 덜 읽힌 줄은 못 읽은 것이 null이고 unsure에 들어간다. 지어내지 않는다', () => {
  expect(items(read(sheet(change(1, { 6: '3600' }))))[1]).toMatchObject({ qty: '3', unitPrice: null, amount: '108.00', unsure: ['unitPrice'] });
  expect(items(read(sheet(change(1, { 7: '' }))))[1]).toMatchObject({ qty: '3', unitPrice: '36.00', amount: null, unsure: ['amount'] });
  expect(items(read(sheet(change(1, { 6: '', 7: '' }))))[1]).toMatchObject({ code: 'NS2155', unitPrice: null, amount: null, unsure: ['unitPrice', 'amount'] });
});

test('모르는 코드의 줄도 나온다. 코드 칸의 글자가 code이고, 이름과 규격이 있다', () => {
  const page = read(sheet([...GOODS.slice(0, 3), ['4', 'ZZ7777', '6', 'CS', '12/90G', 'PUMPKIN PORRIDGE', '13.00', '78.00', ''], ...GOODS.slice(3)]));
  expect(items(page).map((l) => l.code)).toEqual(['NS2140', 'NS2155', 'JM0310', 'ZZ7777', 'GR7702', 'GR7719', 'PK1008', 'DR5501']);
  expect(items(page)[3]).toMatchObject({ code: 'ZZ7777', name: 'PUMPKIN PORRIDGE', size: '12/90G', qty: '6', unitPrice: '13.00', amount: '78.00', unsure: [] });
});

test('같은 코드가 두 줄이면 두 줄 다 나온다', () => {
  const page = read(sheet([...GOODS, ['8', 'NS2140', '1', 'CS', '20/75G', 'SHRIMP CHIPS SPICY', '22.00', '22.00', '']]));
  expect(items(page).filter((l) => l.code === 'NS2140').map((l) => l.qty)).toEqual(['2', '1']);
});

test('처음 거래하는 회사: 아는 코드가 하나도 없어도 줄이 나오고, 회사는 종이에 적힌 이름이다', () => {
  const page = read(sheet(GOODS), [DARA]);
  expect(page).toMatchObject({ supplierId: null, supplier: 'GANA TRADING INC.' });
  expect(items(page).map((l) => [l.code, l.qty, l.amount])).toEqual(GOODS.map((g) => [g[1], g[2], g[7]]));
});

test('처음 거래하는 회사라도 단가가 안 읽힌 줄을 빼먹지 않는다', () => {
  const lines = items(read(sheet(change(3, { 6: '625' })), []));
  expect(lines.map((l) => l.code)).toEqual(GOODS.map((g) => g[1]));
  expect(lines[3]).toMatchObject({ code: 'GR7702', unitPrice: null, amount: '31.25', unsure: ['unitPrice'] });
});

test('종이에 우리가 아는 이름이 있으면 코드가 몇 개 안 맞아도 그 거래처다', () => {
  const page = read(sheet(GOODS), [{ ...DARA, name: 'Gana Trading' }]);
  expect(page).toMatchObject({ supplierId: 'dara', supplier: null });
});

test('설명이 다음 줄에 있고 그 줄에 바코드가 있는 표도 읽는다', () => {
  const two = GOODS.flatMap(([, code, qty, unit, size, name, price, amount]) => [
    ['', code!, qty!, unit!, '', '', price!, amount!, ''],
    ['', '', '', '', '', `${name} ${size}`, '', '', '8801043015653'],
  ]);
  const page = read(sheet(two, { gap: 40 }));
  expect(items(page).map((l) => [l.code, l.qty, l.amount])).toEqual(GOODS.map((g) => [g[1], g[2], g[7]]));
  expect(items(page)[1]).toMatchObject({ name: 'CHOCO STICK ORIGINAL', size: '40/47G', barcode: '8801043015653' });
});

test('배송비, 유류비, 세금은 charge이고 할인은 음수다. 소계와 총액은 줄이 아니다', () => {
  const foot = [[], ...[['SUBTOTAL', '459.47'], ['FUEL SURCHARGE', '4.50'], ['DISCOUNT', '10.00'], ['SALES TAX', '0.00'], ['TOTAL DUE', '453.97']].map(([a, b]) => ['', '', '', '', '', '', a!, b!, ''])];
  const page = read(sheet(GOODS, { foot }));
  expect(page.lines.filter((l) => l.kind === 'charge').map((l) => [l.name, l.amount])).toEqual([['FUEL SURCHARGE', '4.50'], ['DISCOUNT', '-10.00']]);
  expect(items(page)).toHaveLength(7);
  expect(page.total).toBe('453.97');
});

const foot = (...lines: [string, string][]) => [[], ...lines.map(([a, b]) => ['', '', '', '', '', '', a, b, ''])];

test('병이나 캔 보증금도 더해야 총액이 맞는 돈이다. 먼저 낸 보증금은 아니다', () => {
  const page = read(sheet(GOODS, { foot: foot(['SUBTOTAL', '459.47'], ['BOTTLE DEPOSIT', '2.40'], ['CRV', '1.20'], ['TOTAL', '463.07']) }));
  expect(page.lines.filter((l) => l.kind === 'charge').map((l) => [l.name, l.amount])).toEqual([['BOTTLE DEPOSIT', '2.40'], ['CRV', '1.20']]);
  expect(page.total).toBe('463.07');
  const paid = read(sheet(GOODS, { foot: foot(['TOTAL', '459.47'], ['DEPOSIT RECEIVED', '100.00']) }));
  expect(paid.lines.filter((l) => l.kind === 'charge')).toEqual([]);
});

test('다 냈거나 지난 외상이 더해진 종이에서도 총액은 이 invoice의 것이다', () => {
  expect(read(sheet(GOODS, { foot: foot(['TOTAL', '459.47'], ['PAID', '459.47'], ['BALANCE DUE', '$0.00']) })).total).toBe('459.47');
  const owed = foot(['INVOICE TOTAL', '459.47'], ['PREVIOUS BALANCE', '1200.00'], ['TOTAL DUE', '1659.47']);
  expect(read(sheet(GOODS, { foot: owed })).total).toBe('459.47');
  // With two pages only both together say which total is right.
  const first = { ...read(sheet(GOODS.slice(0, 3), { foot: [] })), pageNo: 1 };
  const second = { ...read(sheet(GOODS.slice(3), { foot: owed })), pageNo: 2 };
  expect(mergePages([first, second]).total).toBe('459.47');
  // Nothing fits: the last one on the paper, for a person to look at.
  expect(read(sheet(GOODS, { foot: foot(['TOTAL', '500.00'], ['BALANCE DUE', '510.00']) })).total).toBe('510.00');
  const free = GOODS.slice(0, 2).map((row) => row.map((t, c) => (c === 6 || c === 7 ? '0.00' : t)));
  expect(read(sheet(free, { foot: foot(['TOTAL', '0.00']) })).total).toBe('0.00');
});

test('단가와 금액이 0이면 무상, 품절이라고 적혔거나 보낸 수량이 0이면 out', () => {
  expect(items(read(sheet(change(2, { 6: '0.00', 7: '0.00' }))))[2]).toMatchObject({ qty: '1', unitPrice: '0.00', amount: '0.00', out: false, unsure: [] });
  expect(items(read(sheet(change(2, { 2: '0', 6: '$0.00', 7: '$0.00' }))))[2]).toMatchObject({ qty: '0', out: true, unsure: [] });
  expect(items(read(sheet(change(2, { 5: 'HOT NOODLE OUT OF STOCK', 6: '', 7: '' }))))[2]).toMatchObject({ code: 'JM0310', out: true, unsure: [] });
});

test('"OUT OF STOCK ITEMS"라는 제목 아래에 가격 없이 나온 줄은 품절이다', () => {
  const rows = [...GOODS.slice(0, 6), ['', '', '', '', '', 'OUT OF STOCK ITEMS', '', '', ''], ['7', 'DR5501', '2', 'CS', '24/500ML', 'BARLEY TEA', '', '', '']];
  expect(items(read(sheet(rows))).map((l) => [l.code, l.out, l.unsure])).toEqual([...GOODS.slice(0, 6).map((g) => [g[1], false, []]), ['DR5501', true, []]]);
  // Its words can come in any order, with a space lost.
  const turned = sheet([...GOODS.slice(0, 6), ['', '', '', 'OUT', '', 'OFSTOCK', 'ITEMS', '', ''], rows[7]!]).sort((a, b) => Number(a.t === 'OUT') - Number(b.t === 'OUT'));
  expect(items(read(turned)).at(-1)).toMatchObject({ code: 'DR5501', out: true, unsure: [] });
  // The title and the line can also end up in one row.
  expect(items(read(sheet(change(6, { 3: 'OUT', 5: 'BARLEY TEA', 6: 'OF', 7: 'STOCK' }))))[6]).toMatchObject({ code: 'DR5501', out: true, unsure: [] });
});

test('이름이 두 말로 두 번 적혀 있으면 한 번만 쓴다. 다음 줄로 이어지면 이어 붙인다', () => {
  const twice = GOODS.flatMap(([, code, qty, unit, size, name, price, amount]) => [
    ['', code!, qty!, unit!, '', `XQ ${size}`, price!, amount!, ''],
    ['', '', '', '', '', `${name} ${size}`, '', '', ''],
  ]);
  expect(items(read(sheet(twice, { gap: 40 })))[1]).toMatchObject({ name: 'CHOCO STICK ORIGINAL', size: '40/47G' });
  const wrapped = GOODS.flatMap((row) => [row, ['', '', '', '', '', 'FAMILY PACK', '', '', '']]);
  expect(items(read(sheet(wrapped, { gap: 40 })))[1]).toMatchObject({ name: 'CHOCO STICK ORIGINAL FAMILY PACK', size: '40/47G' });
});

test('빼기나 괄호가 붙은 금액은 음수다', () => {
  expect(items(read(sheet(change(1, { 2: '-1', 7: '-36.00' }))))[1]).toMatchObject({ qty: '-1', unitPrice: '36.00', amount: '-36.00', unsure: [] });
  expect(items(read(sheet(change(1, { 2: '1', 7: '(36.00)' }))))[1]).toMatchObject({ qty: '-1', amount: '-36.00' });
});

test('무게로 파는 줄은 lb이고 수량은 소수다. 센트에서 반올림한 금액은 맞는 것으로 본다', () => {
  const lb = items(read(sheet(change(3, { 2: '12.35', 3: 'LB', 6: '3.99', 7: '49.28' }))))[3];
  expect(lb).toMatchObject({ qty: '12.35', unit: 'lb', unitPrice: '3.99', amount: '49.28', unsure: [] });
  // Nobody sends 12.35 boxes.
  expect(items(read(sheet(change(3, { 2: '12.35', 3: 'CS', 6: '3.99', 7: '49.28' }))))[3]).toMatchObject({ unit: 'box', unsure: ['qty'] });
});

test('단위가 수량에 붙어 있거나, 칸 제목이 CASE와 EACH면 그것으로 안다. 이 종이에 단위가 아예 없으면 박스다', () => {
  const stuck = GOODS.map((row) => row.map((t, c) => (c === 2 ? `${t}${row[3]}` : c === 3 ? '' : t)));
  expect(items(read(sheet(stuck))).map((l) => [l.qty, l.unit])).toEqual(GOODS.map((g) => [g[2], g[3] === 'EA' ? 'each' : 'box']));

  const split = GOODS.map((row) => (row[3] === 'EA' ? row.map((t, c) => (c === 2 ? '' : c === 3 ? row[2]! : t)) : row.map((t, c) => (c === 3 ? '' : t))));
  expect(items(read(sheet(split, { titles: ['', 'CODE', 'CASE', 'EACH', 'SIZE', 'DESCRIPTION', 'PRICE', 'AMOUNT', 'UPC'] }))).map((l) => l.unit)).toEqual(GOODS.map((g) => (g[3] === 'EA' ? 'each' : 'box')));

  const none = GOODS.map((row) => row.map((t, c) => (c === 3 ? '' : t)));
  const plain = items(read(sheet(none, { titles: TITLES.map((t) => (t === 'Unit' ? '' : t)) })));
  expect(plain.every((l) => l.unit === 'box' && !l.unsure.length)).toBe(true);
});

test('상품 이름에 있는 BAG이나 BOX는 단위가 아니다', () => {
  const none = GOODS.map((row) => row.map((t, c) => (c === 3 ? '' : c === 5 ? `${t} BAG` : t)));
  expect(items(read(sheet(none, { titles: TITLES.map((t) => (t === 'Unit' ? '' : t)) }))).map((l) => l.unit)).toEqual(GOODS.map(() => 'box'));
});

test('다른 줄에는 단위가 있는데 이 줄만 안 읽혔으면 묻는다', () => {
  expect(items(read(sheet(change(1, { 3: '' }))))[1]).toMatchObject({ unit: null, unsure: ['unit'] });
});

test('번호, 날짜, 총액, 쪽을 읽는다. 이름표의 오른쪽에 있어도, 아래에 있어도', () => {
  expect(read(sheet(GOODS))).toMatchObject({ number: 'GT-20418', date: '2026-12-22', total: '474.47', pageNo: 1, pageCount: 1 });
  const head = [
    ['', 'GANA TRADING INC.', '', '', '', '', '', 'Page 2 of 3', ''],
    ['', '', '', '', '', '', 'Invoice No: 31-0045127', '', ''],
    ['', '', '', '', '', '', 'Due Date', '01/21/2027', ''],
    ['', '', '', '', '', '', 'Invoice Date', '22-Dec-26', ''],
    [],
  ];
  expect(read(sheet(GOODS, { head }))).toMatchObject({ number: '31-0045127', date: '2026-12-22', pageNo: 2, pageCount: 3 });
  // "CHAPAGETTI" is no page, and 4/4 is a size.
  const noodles = change(5, { 4: '4/4/4.5OZ', 5: 'CHAPAGETTI MULTI 4/4/4.5OZ' });
  expect(read(sheet(noodles, { head: [...head.slice(1), []] }))).toMatchObject({ pageNo: null, pageCount: null });
  expect(read(sheet(GOODS, { head: [], foot: [] }))).toMatchObject({ number: null, date: null, total: null, pageNo: null, pageCount: null });
});

test('배달 날짜만 적힌 종이는 그 날짜를 쓴다. 다른 날짜가 있으면 그것이 먼저이고, 낼 날짜는 안 쓴다', () => {
  const dated = (...dates: [string, string][]) => read(sheet(GOODS, { head: [...HEAD.slice(0, 1), ...dates.map(([title, day]) => ['', '', '', '', '', '', title, day, '']), []] })).date;
  expect(dated(['DELIVERY DATE:', '12/22/26'])).toBe('2026-12-22');
  expect(dated(['DELIVERY DATE:', '12/22/26'], ['INVOICE DATE:', '12/21/26'])).toBe('2026-12-21');
  expect(dated(['DUE DATE:', '01/21/27'])).toBeNull();
});

test('area는 그 줄을 덮는 0~1 비율이다', () => {
  const page = read(sheet(GOODS, { sink: 0, curve: 0 }));
  const { area } = items(page)[0]!;
  // The first goods stand 5 lines below the top: 300 + 5 * 44 = 520 of 3,400.
  expect(area!.y).toBeLessThan(520 / 3400);
  expect(area!.y + area!.h).toBeGreaterThan(520 / 3400);
  expect(area!.h).toBeLessThan(0.03);
  expect(area!.x).toBeLessThan(170 / 2600);
  expect(area!.x + area!.w).toBeGreaterThan(1900 / 2600);
});

test('거래처에 적어 둔 표 모양이 있으면 줄이 두 개뿐이어도 그대로 쓴다', () => {
  // One box each: nothing on this page says which of the three is the price.
  const two = [GOODS[2]!, GOODS[5]!].map((row) => [...row.slice(0, 2), '', ...row.slice(3, 6), '1.50', row[6]!, row[7]!]);
  const known = read(sheet(two, { foot: [] }), [{ ...GANA, layout: { n: 3, price: 1, amount: 2 } }]);
  expect(items(known).map((l) => [l.qty, l.unitPrice, l.amount])).toEqual([['1', '19.50', '19.50'], ['1', '54.00', '54.00']]);
  expect(known.layout).toEqual({ n: 3, price: 1, amount: 2 });
});

test('글자가 없는 쪽은 빈 쪽이다', () => {
  expect(read([])).toEqual({ supplierId: null, supplier: null, number: null, date: null, pageNo: null, pageCount: null, total: null, layout: null, lines: [] });
});

test('mergePages: 빠진 장을 알고, 총액은 마지막 장의 것이고, 줄은 장 순서대로다', () => {
  const page = (pageNo: number, more: Partial<ReadPage> = {}): ReadPage => ({ ...read(sheet([GOODS[pageNo]!], { foot: [] })), pageNo, pageCount: 3, ...more });
  const merged = mergePages([page(3, { total: '99.00' }), page(1, { total: null })]);
  expect(merged).toMatchObject({ supplierId: 'gana', number: 'GT-20418', date: '2026-12-22', pageCount: 3, missingPages: [2], total: '99.00' });
  // The photos keep the order they were taken in; only the lines follow the numbers on the paper.
  expect(merged.lines.map((l) => [l.page, l.code])).toEqual([[2, 'NS2155'], [1, 'GR7702']]);
  expect(mergePages([page(1, { pageNo: null, pageCount: null })]).missingPages).toEqual([]);
});
