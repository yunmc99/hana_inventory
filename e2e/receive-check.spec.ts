import type { InvoiceView } from '@hana/core';
import type { Page } from '@playwright/test';
import type { Made } from '../server/test/fixtures/invoice';
import { call, expect, found, openMenu, setStock, test } from './fixtures';
import { button, choose, heading, pdf, photo, printed } from './papers';
import { invoicePhoto } from '../server/test/fixtures/invoice';

test.use({ more: 'receive' });

const STICKS = ['NS2155', '3', 'CS', 'CHOCO STICK ORIGINAL', '40/47G', '36.00', '108.00'];
const CHIPS = ['NS2140', '2', 'CS', 'SHRIMP CHIPS SPICY', '20/75G', '24.00', '48.00'];
const BOWL = ['JM0310', '1', 'CS', 'HOT NOODLE BOWL', '16/114G', '19.20', '19.20'];
const total = (lines: string[][]) => lines.reduce((sum, l) => sum + Number(l[6]), 0).toFixed(2);

const paper = (lines: string[][], more: Made = {}): Made => ({ date: printed(6), lines, charges: [['TOTAL', total(lines)]], ...more });
const line = (page: Page, name: string) => page.getByTestId('line').filter({ hasText: name, visible: true });
const tab = (page: Page, name: RegExp) => page.getByRole('tab', { name }).filter({ visible: true });
const strip = (page: Page) => page.getByTestId('paper').filter({ visible: true });
const mark = (page: Page) => page.getByTestId('mark').filter({ visible: true });
const view = (page: Page) => call<InvoiceView>(page, 'GET', `/api/invoices/${/receive\/([0-9a-f-]{36})/.exec(page.url())![1]}`);

/** Puts an invoice in and waits until it can be checked. */
async function put(page: Page, ...pages: Made[]) {
  await openMenu(page, '입고');
  await choose(page, 'PDF 올리기', [pdf(...pages)]);
  await expect(tab(page, /하나씩 확인/)).toBeVisible({ timeout: 10_000 });
}

/** How far down the page the mark is, and whether it is in sight. The page moves under the strip, so the mark itself hardly does. */
async function markAt(page: Page): Promise<{ down: number; inside: boolean }> {
  const [m, s, p] = [await mark(page).boundingBox(), await strip(page).boundingBox(), await page.getByTestId('page').filter({ visible: true }).boundingBox()];
  return { down: Math.round(m!.y - p!.y), inside: m!.y >= s!.y && m!.y + m!.height <= s!.y + s!.height };
}

test('"3박스 맞아요"를 누르면 다음 상품으로 가고 종이의 표시도 그 줄로 간다', async ({ home }) => {
  await put(home, paper([STICKS, CHIPS, BOWL]));
  await expect(heading(home, '가나상사')).toBeVisible();
  await expect(home.getByText('합계 맞음')).toBeVisible();
  await expect(line(home, '초코 막대과자')).toHaveAttribute('aria-current', 'true');
  await expect(strip(home)).toHaveAccessibleName('invoice에서 초코 막대과자 줄');
  const first = await markAt(home);
  expect(first.inside).toBe(true);

  await button(home, '3박스 맞아요').click();
  await expect(line(home, '바삭 새우칩')).toHaveAttribute('aria-current', 'true');
  await expect(strip(home)).toHaveAccessibleName('invoice에서 바삭 새우칩 줄');
  await expect.poll(async () => (await markAt(home)).down).toBeGreaterThan(first.down);
  await expect.poll(async () => (await markAt(home)).inside).toBe(true);
  await expect(line(home, '초코 막대과자')).toHaveAccessibleName(/확인함/);
  await expect(tab(home, /하나씩 확인 2$/)).toBeVisible();

  // It is kept: another phone, or this one after a while, goes on from here.
  await home.reload();
  await expect(line(home, '바삭 새우칩')).toHaveAttribute('aria-current', 'true');
  await expect(tab(home, /하나씩 확인 2$/)).toBeVisible();
});

test('"달라요" → 2박스 → 목록에 "2박스 옴"', async ({ home }) => {
  await put(home, paper([STICKS, CHIPS]));
  await button(home, '달라요').click();
  await expect(heading(home, '초코 막대과자, 몇 박스 왔어요?')).toBeVisible();
  await expect(home.getByText('invoice에는 3박스예요.')).toBeVisible();
  await expect(home.getByText('invoice와 같아요')).toBeVisible();
  await button(home, '1박스 빼기').click();
  await expect(home.getByText('1박스 덜 온 것으로 적고 80개만 넣어요')).toBeVisible();
  await button(home, '2박스로 저장').click();
  await expect(line(home, '초코 막대과자')).toContainText('2박스 옴');
  await expect(line(home, '초코 막대과자')).toContainText('1박스 덜 옴');
  await expect(line(home, '바삭 새우칩')).toHaveAttribute('aria-current', 'true');

  // What was checked can be opened again.
  await line(home, '초코 막대과자').click();
  for (let n = 0; n < 2; n++) await button(home, '1박스 빼기').click();
  await expect(home.getByText('안 온 것으로 적고 재고에 안 넣어요')).toBeVisible();
  await button(home, '안 옴으로 저장').click();
  await expect(line(home, '초코 막대과자')).toContainText('안 옴');
  await expect.poll(async () => (await view(home)).lines[0]).toMatchObject({ qty: 3, got: 0, state: 'ok' });
});

test('"달라요" → invoice 숫자를 고치면 합계를 다시 본다', async ({ home }) => {
  // The amount and the total say two cases. The paper says three, and the app believed it.
  await put(home, paper([STICKS, CHIPS], { charges: [['TOTAL', '120.00']] }));
  await expect(home.getByText('합계 안 맞음')).toBeVisible();
  await button(home, '달라요').click();
  await button(home, '앱이 invoice를 잘못 읽었어요').click();
  await expect(home.getByText('3박스면 $108.00, invoice 금액은 $108.00')).toBeVisible();
  await button(home, '1박스 빼기').click();
  await expect(home.getByText('아직 안 맞아요')).toBeVisible();
  await home.getByLabel('금액', { exact: true }).fill('72');
  await expect(home.getByText('2박스면 $72.00, invoice 금액은 $72.00')).toBeVisible();
  await button(home, '저장').click();
  await expect(home.getByText('합계 맞음')).toBeVisible();
  await expect(button(home, '2박스 맞아요')).toBeVisible();
  await expect.poll(() => view(home)).toMatchObject({ sum: 1_200_000, problems: [], lines: [{ qty: 2, amount: 720_000 }, {}] });
});

test('애매한 것: 흐린 수량, 처음 보는 상품(묶기, 다른 상품 찾기, 새 상품), 무상, 안 온 물건을 하나씩 답한다', async ({ home }) => {
  const lines = [
    ['NS2155', '', 'CS', 'CHOCO STICK ORIGINAL', '40/47G', '36.00', '108.00'],
    ['PC6011', '2', 'CS', 'POTATO CHIPS SALTED', '16/60G', '21.00', '42.00'],
    ['PD7238', '1', 'CS', 'KOREAN PEAR DRINK', '72/238ML', '43.20', '43.20'],
    ['AL2435', '2', 'CS', 'HONEY BUTTER ALMOND', '24/35G', '26.40', '52.80'],
    ['JM0310', '1', 'CS', 'HOT NOODLE BOWL', '16/114G', '0.00', '0.00'],
  ];
  await put(home, paper(lines, { date: printed(2) }));
  // Nothing on the list yet, so the questions come first.
  await expect(tab(home, /애매한 것 6$/)).toHaveAttribute('aria-selected', 'true');

  await expect(heading(home, '초코 막대과자, 3박스 왔어요?')).toBeVisible();
  await expect(home.getByText('수량이 잘 안 보여요. $108.00이면 3박스예요.')).toBeVisible();
  await expect(strip(home)).toHaveAccessibleName('invoice에서 초코 막대과자 줄');
  await button(home, '네, 3박스 왔어요').click();

  await expect(heading(home, '이 상품이랑 같은 거예요?')).toBeVisible();
  await expect(home.getByText('invoice에는 “POTATO CHIPS SALTED” 2박스예요.')).toBeVisible();
  await expect(home.getByText('바삭 감자칩').filter({ visible: true })).toBeVisible();
  await button(home, '네, 같은 상품이에요').click();

  await expect(home.getByText('invoice에는 “KOREAN PEAR DRINK” 1박스예요.')).toBeVisible();
  await button(home, /^(다른 상품 찾기|있는 상품 찾기)$/).click();
  await expect(heading(home, '어느 상품이에요?')).toBeVisible();
  await home.getByLabel('상품 찾기', { exact: true }).fill('주스');
  await home.getByRole('radio', { name: /^배 주스/ }).click();
  await button(home, '묶기').click();

  await expect(home.getByText('invoice에는 “HONEY BUTTER ALMOND” 2박스예요.')).toBeVisible();
  await button(home, /새 상품/).click();
  await expect(heading(home, '새 상품 추가')).toBeVisible();
  await expect(home.getByLabel('이름', { exact: true })).toHaveValue('HONEY BUTTER ALMOND');
  await expect(home.getByLabel('규격', { exact: true })).toHaveValue('35g');
  await expect(home.getByText('개당 $1.10에 샀어요')).toBeVisible();
  await home.getByLabel('이름', { exact: true }).fill('허니버터 아몬드');
  await expect(home.getByLabel('1박스 개수', { exact: true })).toHaveValue('24');
  await button(home, '추가하고 48개 넣기').click();

  await expect(heading(home, '얼큰 라면 큰사발 1박스, 받으셨어요?')).toBeVisible();
  await expect(home.getByText('금액이 $0이에요. 무상으로 온 것 같아요.')).toBeVisible();
  await button(home, '아니요, 안 왔어요').click();

  await expect(heading(home, '얼큰 라면 2박스, 계속 기다릴까요?')).toBeVisible();
  await expect(home.getByText(/발주했는데 invoice에 없어요\./)).toBeVisible();
  await button(home, '아니요, 발주 취소할게요').click();

  await expect(heading(home, '애매한 것을 다 봤어요')).toBeVisible();
  await tab(home, /하나씩 확인/).click();
  await expect(home.getByTestId('line').filter({ visible: true })).toHaveCount(5);
  await expect(line(home, '바삭 감자칩')).toContainText('2박스');
  await expect(line(home, '배 주스')).toHaveAccessibleName(/확인함/);
  await expect(line(home, '허니버터 아몬드')).toContainText('48개');
  await expect(line(home, '얼큰 라면 큰사발')).toContainText('안 옴');
  await expect(button(home, '입고 완료')).toBeEnabled();
  await expect.poll(async () => (await view(home)).canFinish).toBe(true);
});

test('등록 안 된 회사면 읽은 이름이 채워진 거래처 추가가 열리고, 저장하면 확인으로 돌아온다', async ({ home }) => {
  await put(home, paper([['NF1001', '2', 'CS', 'HONEY BUTTER ALMOND', '24/35G', '26.40', '52.80']], { supplier: 'NEW DAWN FOODS' }));
  await expect(heading(home, '처음 보는 회사예요')).toBeVisible();
  await expect(home.getByText('invoice에는 “NEW DAWN FOODS”라고 적혀 있어요.')).toBeVisible();
  await button(home, '새 거래처로 추가').click();
  await expect(heading(home, '거래처 추가')).toBeVisible();
  await expect(home.getByLabel('이름', { exact: true })).toHaveValue('NEW DAWN FOODS');
  await home.getByLabel('이메일', { exact: true }).fill('order@dawn.example');
  await button(home, '저장').click();
  await expect(tab(home, /애매한 것 1$/)).toBeVisible();
  await expect(heading(home, 'NEW DAWN FOODS')).toBeVisible();
  await expect(home.getByText('invoice에는 “HONEY BUTTER ALMOND” 2박스예요.')).toBeVisible();
});

test('이미 있는 거래처면 골라서 이어 간다', async ({ home }) => {
  await put(home, paper([['NF1001', '2', 'CS', 'HONEY BUTTER ALMOND', '24/35G', '26.40', '52.80']], { supplier: 'NEW DAWN FOODS' }));
  await button(home, '있는 거래처예요').click();
  await button(home, '다라유통').click();
  await expect(heading(home, '다라유통')).toBeVisible();
  await expect(home.getByText('invoice에는 “HONEY BUTTER ALMOND” 2박스예요.')).toBeVisible();
});

test('"재고를 셀 때 이 물건도 같이 셌나요?"가 한 번만 나온다', async ({ home }) => {
  await setStock(home, '초코 막대과자', 7);
  await setStock(home, '바삭 새우칩', 9);
  await put(home, paper([STICKS, CHIPS, BOWL]));
  await tab(home, /애매한 것 1$/).click();
  await expect(heading(home, '재고를 셀 때 이 물건도 같이 셌나요?')).toHaveCount(1);
  await expect(home.getByText(/^초코 막대과자, 바삭 새우칩/)).toBeVisible();
  await button(home, '아니요, 새로 왔어요').click();
  await expect(heading(home, '애매한 것을 다 봤어요')).toBeVisible();
  await button(home, /하나씩 확인, 3개 남음/).click();
  for (const n of [3, 2, 1]) await button(home, `${n}박스 맞아요`).click();
  await button(home, '입고 완료').click();
  await expect(heading(home, '입고했어요')).toBeVisible();
  expect(await found(home, '초코 막대과자')).toMatchObject([{ stock: 127 }]);
});

test('둘 다 끝나야 "입고 완료"가 켜진다', async ({ home }) => {
  await put(home, paper([STICKS, ['PC6011', '2', 'CS', 'POTATO CHIPS SALTED', '16/60G', '21.00', '42.00']]));
  await expect(button(home, '입고 완료')).toHaveCount(0);
  await button(home, '3박스 맞아요').click();
  await expect(button(home, '입고 완료')).toHaveCount(0);
  await button(home, '애매한 것 1개 보기').click();
  await button(home, '네, 같은 상품이에요').click();
  await expect(home.getByText('2가지, 152개').filter({ visible: true })).toBeVisible();
  await expect(button(home, '입고 완료')).toBeEnabled();
});

test('완료 화면: 늘어난 재고, 바뀐 가격, 안 넣은 것. 입고 취소를 누르면 재고가 돌아온다', async ({ home }) => {
  await put(home, paper([STICKS, CHIPS, ['ZZ9001', '1', 'CS', 'MYSTERY BOX', '10/1KG', '50.00', '50.00']]));
  await button(home, '달라요').click();
  await button(home, '1박스 빼기').click();
  await button(home, '2박스로 저장').click();
  await button(home, '2박스 맞아요').click();
  await button(home, '애매한 것 1개 보기').click();
  await button(home, '나중에 정하기').click();
  await button(home, '입고 완료').click();

  await expect(heading(home, '입고했어요')).toBeVisible();
  const goods = (name: string) => home.getByTestId('landed').filter({ hasText: name });
  await expect(goods('초코 막대과자')).toHaveText(/80.*\+80/);
  await expect(goods('바삭 새우칩')).toHaveText(/43.*\+40/);
  const price = (name: string) => home.getByTestId('price').filter({ hasText: name });
  await expect(heading(home, '개당 가격이 바뀐 상품 2')).toBeVisible();
  await expect(price('초코 막대과자')).toHaveText(/\$1\.00.*\$0\.90.*10센트 내림/);
  await expect(price('바삭 새우칩')).toHaveText(/\$1\.10.*\$1\.20.*10센트 오름/);
  await expect(heading(home, '재고에 안 넣은 것')).toBeVisible();
  await expect(home.getByTestId('left-out').filter({ hasText: '초코 막대과자' })).toContainText('1박스 덜 옴');
  await expect(home.getByTestId('left-out').filter({ hasText: 'MYSTERY BOX' })).toContainText('나중에 정하기');
  expect(await found(home, '바삭 새우칩')).toMatchObject([{ stock: 43 }]);

  await button(home, '입고 취소').click();
  await button(home, '되돌리기').click();
  await expect(button(home, '입고 완료')).toBeEnabled();
  expect(await found(home, '바삭 새우칩')).toMatchObject([{ stock: 3 }]);
  expect(await found(home, '초코 막대과자')).toMatchObject([{ stock: 0 }]);
});

test('나중에 정한 상품은 지난 입고에서 마저 정하면 그때 재고에 들어간다', async ({ home }) => {
  await put(home, paper([STICKS, ['PC6011', '2', 'CS', 'POTATO CHIPS SALTED', '16/60G', '21.00', '42.00']]));
  await button(home, '3박스 맞아요').click();
  await button(home, '애매한 것 1개 보기').click();
  await button(home, '나중에 정하기').click();
  await tab(home, /^하나씩 확인/).click();
  // Nobody has checked it, so it must not look or sound as if.
  await expect(line(home, 'POTATO CHIPS SALTED')).not.toHaveAccessibleName(/확인함/);
  await expect(line(home, '초코 막대과자')).toHaveAccessibleName(/확인함/);
  await button(home, '입고 완료').click();
  await button(home, '대시보드로').click();
  await openMenu(home, '입고');
  await button(home, /^지난 입고/).click();
  await button(home, /^가나상사.*나중에 정할 것 1개/).click();
  await home.getByTestId('left-out').filter({ hasText: 'POTATO CHIPS SALTED' }).click();
  await expect(heading(home, '이 상품이랑 같은 거예요?')).toBeVisible();
  await button(home, '네, 같은 상품이에요').click();
  await expect(heading(home, '입고했어요')).toBeVisible();
  await expect(home.getByTestId('landed').filter({ hasText: '바삭 감자칩' })).toContainText('+32');
  expect(await found(home, '바삭 감자칩')).toMatchObject([{ stock: 96 }]);
});

test('이미 입고한 invoice면 그것을 보거나 지울 수 있다', async ({ home }) => {
  await put(home, paper([STICKS]));
  await button(home, '3박스 맞아요').click();
  await button(home, '입고 완료').click();
  await expect(heading(home, '입고했어요')).toBeVisible();
  await put(home, paper([STICKS]));
  await expect(heading(home, '이미 입고한 invoice예요')).toBeVisible();
  await button(home, '입고한 것 보기').click();
  await expect(heading(home, '입고했어요')).toBeVisible();
  await home.goBack();
  await button(home, '이 invoice 지우기').click();
  await button(home, '지우기').click();
  await expect(heading(home, 'invoice 넣기')).toBeVisible();
  expect(await call(home, 'GET', '/api/invoices')).toMatchObject([{ state: 'done' }]);
});

test('번호를 못 읽었어도 이미 입고한 것과 같아 보이면 묻고, 다른 invoice면 이어 간다', async ({ home }) => {
  await put(home, paper([STICKS]));
  await button(home, '3박스 맞아요').click();
  await button(home, '입고 완료').click();
  await expect(heading(home, '입고했어요')).toBeVisible();
  await put(home, paper([STICKS], { number: '' }));
  await expect(heading(home, '이미 입고한 invoice 같아요')).toBeVisible();
  await expect(home.getByText('오늘 입고한 것과 거래처, 날짜, 합계가 같아요.')).toBeVisible();
  await button(home, '아니요, 다른 invoice예요').click();
  await expect(heading(home, 'invoice 번호를 못 찾았어요')).toBeVisible();
});

test('읽은 번호와 날짜가 보이고, 잘못 읽었으면 고친다', async ({ home }) => {
  await put(home, paper([STICKS], { number: 'GT-20471' }));
  await button(home, 'invoice 번호 GT-20471, 고치기').click();
  await expect(home.getByLabel('invoice 번호', { exact: true })).toHaveValue('GT-20471');
  await home.getByLabel('invoice 번호', { exact: true }).fill('GT-20477');
  await button(home, '저장').click();
  await expect(button(home, 'invoice 번호 GT-20477, 고치기')).toBeVisible();
  const day = new Date(Date.now() - 6 * 86_400_000);
  await button(home, /^invoice 날짜 .*, 고치기$/).click();
  await expect(home.getByLabel('월', { exact: true })).toHaveValue(String(day.getUTCMonth() + 1));
  await expect(home.getByLabel('일', { exact: true })).toHaveValue(String(day.getUTCDate()));
  const before = new Date(day.getTime() - 86_400_000);
  await home.getByLabel('월', { exact: true }).fill(String(before.getUTCMonth() + 1));
  await home.getByLabel('일', { exact: true }).fill(String(before.getUTCDate()));
  await button(home, '저장').click();
  await expect.poll(() => view(home)).toMatchObject({ number: 'GT-20477', date: before.toISOString().slice(0, 10) });
});

test('같은 장을 두 번 찍었으면 한 장을 뺀다', async ({ home }) => {
  await put(home, paper([STICKS, CHIPS]), paper([STICKS, CHIPS]));
  await tab(home, /애매한 것 1$/).click();
  await expect(heading(home, '같은 장을 두 번 찍었어요?')).toBeVisible();
  await button(home, '네, 2번째 사진을 뺄게요').click();
  await expect(tab(home, /하나씩 확인 2$/)).toBeVisible();
  await expect(home.getByText('합계 맞음')).toBeVisible();
  await expect.poll(() => view(home)).toMatchObject({ pages: [{ n: 1 }], problems: [] });
});

test('다른 종이가 섞였으면 크게 보면서 그 장을 뺀다', async ({ home }) => {
  await put(home, paper([STICKS]), paper([BOWL]));
  await strip(home).click();
  const big = home.getByRole('dialog', { name: 'invoice 크게 보기' });
  await big.getByRole('button', { name: '다음 장' }).click();
  await big.getByRole('button', { name: '이 장 빼기' }).click();
  await expect(big.getByText('이 장에서 읽은 상품도 목록에서 빠져요.')).toBeVisible();
  await big.getByRole('button', { name: '네, 뺄게요' }).click();
  await expect(tab(home, /하나씩 확인 1$/)).toBeVisible();
  await expect.poll(() => view(home)).toMatchObject({ pages: [{ n: 1 }], lines: [{ code: 'NS2155' }] });
  // With one page left there is nothing to take out: that is the whole invoice.
  await strip(home).click();
  await expect(big).toBeVisible();
  await expect(big.getByRole('button', { name: '이 장 빼기' })).toHaveCount(0);
});

test('합계가 안 맞으면 빠진 상품을 넣을 수 있다', async ({ home }) => {
  await put(home, paper([STICKS], { charges: [['TOTAL', '156.00']] }));
  await tab(home, /애매한 것 1$/).click();
  await expect(heading(home, '합계가 안 맞아요')).toBeVisible();
  await expect(home.getByText('줄을 모두 더하면 $108.00인데 invoice 합계는 $156.00이에요. $48.00 모자라요.')).toBeVisible();
  await button(home, '빠진 상품 넣기').click();
  await home.getByLabel('상품코드', { exact: true }).fill('NS2140');
  await home.getByLabel('이름', { exact: true }).fill('SHRIMP CHIPS');
  await button(home, '1박스 더하기').click();
  await home.getByLabel('1박스 가격', { exact: true }).fill('24');
  await expect(home.getByText('2박스면 $48.00')).toBeVisible();
  await button(home, '넣기').click();
  await expect(heading(home, '애매한 것을 다 봤어요')).toBeVisible();
  await expect(home.getByText('합계 맞음')).toBeVisible();
  await tab(home, /하나씩 확인 2$/).click();
  await expect(line(home, '바삭 새우칩')).toContainText('2박스');
});

test('번호와 날짜를 못 읽으면 직접 넣는다', async ({ home }) => {
  await put(home, paper([STICKS], { number: '', date: '' }));
  await tab(home, /애매한 것/).click();
  await expect(heading(home, 'invoice 날짜가 언제예요?')).toBeVisible();
  await button(home, '날짜 넣기').click();
  const day = new Date(Date.now() - 6 * 86_400_000);
  await home.getByLabel('월', { exact: true }).fill(String(day.getUTCMonth() + 1));
  await home.getByLabel('일', { exact: true }).fill(String(day.getUTCDate()));
  await button(home, '저장').click();
  await expect(heading(home, 'invoice 번호를 못 찾았어요')).toBeVisible();
  await button(home, '번호 넣기').click();
  await home.getByLabel('invoice 번호', { exact: true }).fill('A-77');
  await button(home, '저장').click();
  await expect(heading(home, '애매한 것을 다 봤어요')).toBeVisible();
  await expect.poll(() => view(home)).toMatchObject({ number: 'A-77', date: day.toISOString().slice(0, 10), problems: [] });
});

test('빠진 장을 알려주고, 찍으면 그 장도 읽는다', async ({ home }) => {
  // The photo is really read, which takes a while on a small computer.
  test.slow();
  await put(home, paper([STICKS], { page: [1, 2], charges: [] }));
  await tab(home, /애매한 것/).click();
  await expect(heading(home, '2번째 장이 없어요')).toBeVisible();
  await button(home, '2번째 장 찍기').click();
  await choose(home, '사진 고르기', [photo(await invoicePhoto({ made: paper([CHIPS], { page: [2, 2], charges: [['TOTAL', '156.00']] }) }))]);
  await expect(tab(home, /하나씩 확인 2$/)).toBeVisible({ timeout: 35_000 });
  await expect.poll(() => view(home)).toMatchObject({ missingPages: [], lines: [{ page: 1 }, { page: 2 }] });
});

test('줄이 많아도 지금 볼 상품은 늘 보인다', async ({ home }) => {
  const many = Array.from({ length: 14 }, (_, i) => [STICKS, CHIPS, BOWL][i % 3]!);
  await put(home, paper(many));
  const now = home.locator('[data-testid=line][aria-current=true]').filter({ visible: true });
  const inSight = async () => {
    const [row, page, foot] = [await now.boundingBox(), await strip(home).boundingBox(), await button(home, '달라요').boundingBox()];
    return row!.y >= page!.y + page!.height && row!.y + row!.height <= foot!.y;
  };
  await expect(now).toHaveCount(1);
  for (let n = 14; n > 1; n--) {
    // Without waiting for the server: whoever stands at the shelf is faster than that.
    await button(home, /박스 맞아요$/).click();
    await expect(tab(home, new RegExp(`하나씩 확인 ${n - 1}$`))).toBeVisible();
    await expect.poll(inSight).toBe(true);
  }
  await button(home, /박스 맞아요$/).click();
  await expect(button(home, '입고 완료')).toBeEnabled();
});

test('확인하던 invoice를 지울 수 있다', async ({ home }) => {
  await put(home, paper([STICKS]));
  await button(home, '이 invoice 지우기').click();
  await button(home, '지우기').click();
  await expect(heading(home, 'invoice 넣기')).toBeVisible();
  expect(await call(home, 'GET', '/api/invoices')).toEqual([]);
});

test('답이 안 가면 그 상품은 확인 안 한 것으로 돌아온다', async ({ home }) => {
  await put(home, paper([STICKS, CHIPS]));
  await home.route(/\/lines\//, (route) => route.fulfill({ status: 409, json: { code: 'done', message: '이미 입고한 invoice예요.' } }));
  await button(home, '3박스 맞아요').click();
  await expect(home.getByText('이미 입고한 invoice예요.')).toBeVisible();
  await expect(line(home, '초코 막대과자')).toHaveAttribute('aria-current', 'true');
  await expect(tab(home, /하나씩 확인 2$/)).toBeVisible();
});

test('invoice에 찍힌 바코드를 스캔하면 새 상품의 빈 칸이 채워진다', async ({ home }) => {
  await put(home, paper([['8801234567893', '2', 'CS', 'HONEY BUTTER ALMOND', '24/35G', '26.40', '52.80']]));
  const [read] = (await view(home)).lines;
  expect(read!.barcode).toBe('8801234567893');
  await openMenu(home, '스캔');
  await button(home, '번호 직접 입력').click();
  await home.getByLabel('바코드 번호').fill('8801234567893');
  await button(home, '찾기').click();
  await expect(home.getByText('가나상사 invoice에 있어요')).toBeVisible();
  await button(home, '새 상품으로 등록').click();
  await expect(home.getByLabel('이름', { exact: true })).toHaveValue('HONEY BUTTER ALMOND');
  await expect(home.getByLabel('규격', { exact: true })).toHaveValue('35g');
  await expect(home.getByLabel('1박스 개수', { exact: true })).toHaveValue('24');
});
