import type { DashboardData, SupplierRow } from '@hana/core';
import type { Locator, Page } from '@playwright/test';
import { breakMail, call, expect, expectReadable, found, loseAnswers, look, mails, openMenu, setStock, test } from './fixtures';

test.use({ more: 'order' });

const button = (at: Page | Locator, name: string | RegExp) => at.getByRole('button', { name, exact: typeof name === 'string' });
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const title = (page: Page, name: string) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
const toast = (page: Page) => page.getByRole('status').last();
const row = (page: Page, name: string) => page.getByTestId('low').filter({ hasText: name, visible: true });
const box = (page: Page, supplier: string) => page.getByTestId('company').filter({ has: page.getByRole('heading', { name: supplier, exact: true }), visible: true });
/** Another phone picks boxes from the cheapest company. */
async function pickElsewhere(page: Page, name: string, qty: number) {
  const p = (await call<DashboardData>(page, 'GET', '/api/dashboard')).low.find((x) => x.name === name)!;
  await call(page, 'PUT', `/api/cart/${p.id}`, { supplierItemId: p.offers[0]!.item.id, qty, unit: 'box' });
}
const goHome = (page: Page) => openMenu(page, '대시보드');

/** From the first page to the orders by company: shrimp chips from 가나상사, chocolate sticks from 다라유통, and noodles from 사아상회. */
async function toCart(page: Page) {
  await button(page, '한꺼번에 발주').click();
  await title(page, '부족한 상품 3');
  await button(page, '발주서 만들기').click();
  await title(page, '회사별 발주서');
}

async function toMail(page: Page, supplier = '가나상사') {
  await toCart(page);
  await button(box(page, supplier), /확인하기$/).click();
  await title(page, supplier === '사아상회' ? '사아상회 발주서' : `${supplier} 이메일`);
}

test('대시보드 → 발주 → 목록에서 수량을 바꾸고 하나는 0박스 → 상품을 눌러 거래처를 바꿈 → 발주서 → 이메일 확인 → 보내기 → 다음 회사 → 보낸 다음', async ({ home, baseURL }) => {
  await expect(tab(home, '부족 3')).toBeVisible();
  await expect(row(home, '초코 막대과자')).toContainText('없음');
  await button(home, '바삭 새우칩 발주').click();
  await title(home, '바삭 새우칩');
  const offers = home.getByRole('radio');
  await expect(offers).toHaveCount(2);
  await expect(offers.first()).toBeChecked();
  await expect(offers.first()).toContainText(/가나상사.*제일 쌈.*\$1\.10/s);
  await expect(offers.nth(1)).toContainText(/다라유통.*\$1\.30/s);
  await expect(home.getByText('20개, 약 $22.00')).toBeVisible();
  await button(home, '1박스 더하기').click();
  await expect(home.getByText('40개, 약 $44.00')).toBeVisible();
  await button(home, '이대로 정하기').click();

  await title(home, '부족한 상품 3');
  await expect(toast(home)).toContainText('바삭 새우칩 가나상사 2박스');
  await expect(row(home, '바삭 새우칩')).toContainText(/2박스.*가나상사.*개당 \$1\.10.*제일 쌈/s);
  await button(home, '초코 막대과자 1박스 더하기').click();
  await expect(row(home, '초코 막대과자')).toContainText(/2박스.*다라유통/s);
  await expect(row(home, '얼큰 라면 큰사발')).toContainText(/1박스.*사아상회.*가격 모름/s);
  await button(home, '얼큰 라면 큰사발 1박스 빼기').click();
  await expect(row(home, '얼큰 라면 큰사발')).toContainText('안 시킴');

  await button(home, /^초코 막대과자, 다라유통/).click();
  await title(home, '초코 막대과자');
  await home.getByRole('radio', { name: /^마바식품/ }).click();
  await button(home, '이대로 정하기').click();
  await expect(row(home, '초코 막대과자')).toContainText(/2박스.*마바식품.*개당 \$0\.95/s);
  await expect(row(home, '초코 막대과자')).not.toContainText('제일 쌈');
  await expect(home.getByText('회사 2곳, 약 $120.00')).toBeVisible();

  await button(home, '발주서 만들기').click();
  await title(home, '회사별 발주서');
  await expect(home.getByTestId('company')).toHaveCount(2);
  await expect(box(home, '가나상사')).toContainText(/약 \$44\.00.*바삭 새우칩.*2박스/s);
  await button(box(home, '가나상사'), /이메일 확인하기$/).click();

  await title(home, '가나상사 이메일');
  await expect(home.getByText('order@gana.example')).toBeVisible();
  await expect(home.getByText(/상품코드 .+, 20\/75g/)).toBeVisible();
  await home.getByLabel('인사말').fill('안녕하세요, 하나마트입니다.\n이번에는 조금 급해요.');
  await button(home, '이메일 보내기').click();
  await title(home, '가나상사에 보냈어요');
  await expect(home.getByText('1가지를 발주했어요.')).toBeVisible();
  await expect(home.getByText('이제 1곳 남았어요.')).toBeVisible();

  await button(home, '다음 회사 확인하기').click();
  await title(home, '마바식품 이메일');
  await button(home, '이메일 보내기').click();
  await title(home, '마바식품에 보냈어요');
  await expect(home.getByText('모두 보냈어요.')).toBeVisible();
  const sent = await mails(baseURL);
  expect(sent.map((m) => m.to)).toEqual(['order@gana.example', 'order@maba.example']);
  expect(sent[0]!.text).toMatch(/^안녕하세요, 하나마트입니다\.\n이번에는 조금 급해요\.\n\n1\. \S+  바삭 새우칩  20\/75g  2박스\n\n/);
  expect(sent[1]!.text).toMatch(/\n1\. \S+  초코 막대과자  40\/47g  2박스\n/);
  expect(sent[1]!.text).not.toContain('급해요');

  await button(home, '대시보드로').click();
  await expect(tab(home, '오는 중 2')).toHaveAttribute('aria-selected', 'true');
  await expect(box(home, '마바식품')).toContainText(/오늘 발주.*초코 막대과자.*2박스/s);
});

test('보낸 상품은 부족에서 오는 중으로 옮겨 가고, 보낸 발주서는 아래에 남는다', async ({ home }) => {
  await toMail(home);
  await button(home, '이메일 보내기').click();
  await button(home, '발주서').click();
  await title(home, '회사별 발주서');
  await expect(home.getByTestId('company')).toHaveCount(2);
  await expect(home.getByTestId('order')).toContainText(/가나상사.*1가지.*보냄/s);
  // The email that is gone is not what the back button leads to.
  await button(home, '뒤로').click();
  await title(home, '부족한 상품 2');
  await goHome(home);
  await expect(tab(home, '부족 2')).toBeVisible();
  await expect(row(home, '바삭 새우칩')).toHaveCount(0);
  await tab(home, '오는 중 1').click();
  await expect(box(home, '가나상사')).toContainText(/바삭 새우칩.*1박스/s);
});

test('메일이 실패하면 "안 보냈어요"와 다시 보내기가 나오고, 상품은 부족에 남는다', async ({ home, baseURL }) => {
  await toMail(home);
  await home.getByLabel('끝인사').fill('꼭 부탁드려요.');
  await breakMail(baseURL, 'fail');
  await button(home, '이메일 보내기').click();
  await expect(home.getByRole('alert')).toHaveText('안 보냈어요. 메일 서버가 받지 않았어요.');
  await button(home, '뒤로').click();
  await expect(box(home, '가나상사')).toContainText('안 보냈어요. 메일 서버가 받지 않았어요.');
  await goHome(home);
  await expect(tab(home, '부족 3')).toBeVisible();
  await button(home, /가나상사 발주가 안 갔어요/).click();
  await button(box(home, '가나상사'), /이메일 확인하기$/).click();
  // What was written for this email is still there.
  await expect(home.getByLabel('끝인사')).toHaveValue('꼭 부탁드려요.');
  await button(home, '다시 보내기').click();
  await title(home, '가나상사에 보냈어요');
  expect((await mails(baseURL)).map((m) => m.text)).toEqual([expect.stringMatching(/꼭 부탁드려요\.$/)]);
  await button(home, '발주서').click();
  await expect(home.getByText(/안 보냈어요/)).toHaveCount(0);
});

test('메일이 갔는지 모르면 다시 보내기 전에 묻는다', async ({ home, baseURL }) => {
  await toMail(home);
  await breakMail(baseURL, 'doubt');
  await button(home, '이메일 보내기').click();
  await title(home, '회사별 발주서');
  const company = box(home, '가나상사');
  await expect(company).toContainText('메일이 갔는지 확인하지 못했어요.');
  await expect(button(company, /이메일 확인하기$/)).toHaveCount(0);
  await expect(button(company, /더하기$/)).toHaveCount(0);
  // Another phone changes the draft meanwhile. The card still says what may have gone out.
  await pickElsewhere(home, '바삭 새우칩', 9);
  await look(home);
  await expect(company).toContainText(/바삭 새우칩.*1박스/s);
  await expect(company).not.toContainText('9박스');
  await button(company, '갔어요').click();
  await expect(toast(home)).toContainText('가나상사 보냄');
  await expect(box(home, '가나상사')).toHaveCount(0);
  await goHome(home);
  await expect(tab(home, '오는 중 1')).toBeVisible();
  expect(await mails(baseURL)).toEqual([]);

  await button(home, '한꺼번에 발주').click();
  await button(home, '발주서 만들기').click();
  await button(box(home, '다라유통'), /이메일 확인하기$/).click();
  await breakMail(baseURL, 'doubt');
  await button(home, '이메일 보내기').click();
  await button(box(home, '다라유통'), '안 갔어요').click();
  // It is an ordinary order again, sent only after a look at it.
  await button(box(home, '다라유통'), /이메일 확인하기$/).click();
  await button(home, '이메일 보내기').click();
  await title(home, '다라유통에 보냈어요');
  expect((await mails(baseURL)).map((m) => m.to)).toEqual(['order@dara.example']);
});

test('보냈는데 답이 끊겨도 메일은 한 통이고, 다시 연결되면 보낸 것으로 나온다', async ({ home, baseURL }) => {
  test.slow();
  await toMail(home);
  const heal = await loseAnswers(home, '**/api/orders');
  await button(home, '이메일 보내기').click();
  await expect.poll(async () => (await mails(baseURL)).length).toBe(1);
  await heal();
  await title(home, '가나상사에 보냈어요');
  expect(await mails(baseURL)).toHaveLength(1);
});

test('이메일 없는 거래처는 "내용 복사"와 "발주했어요"가 나온다', async ({ home, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await toMail(home, '사아상회');
  await expect(home.getByText('이메일 없음')).toBeVisible();
  await expect(button(home, '이메일 보내기')).toHaveCount(0);
  await button(home, '내용 복사').click();
  await expect(toast(home)).toContainText('내용 복사함');
  await expectReadable(toast(home).getByText('내용 복사함'));
  expect(await home.evaluate(() => navigator.clipboard.readText())).toMatch(/1\. BIG1  얼큰라면\)큰사발  16\/114g  1박스/);
  await button(home, '발주했어요').click();
  await title(home, '사아상회에 발주했어요');
  expect(await mails(baseURL)).toEqual([]);
  await goHome(home);
  await expect(tab(home, '오는 중 1')).toBeVisible();
});

test('"전화로 시킴": 거래처와 수량을 넣으면 오는 중에 나온다', async ({ home }) => {
  await button(home, '바삭 새우칩 발주').click();
  await button(home, '전화로 시켰어요').click();
  const sheet = home.getByRole('dialog', { name: '전화로 시킴' });
  await expect(sheet.getByRole('radio', { name: '가나상사' })).toBeChecked();
  // Any company, also one that never sold it here.
  await sheet.getByRole('radio', { name: '마바식품' }).click();
  await button(sheet, '1박스 더하기').click();
  await button(sheet, '오는 중에 넣기').click();
  await expect(tab(home, '오는 중 1')).toHaveAttribute('aria-selected', 'true');
  await expect(box(home, '마바식품')).toContainText(/바삭 새우칩.*2박스/s);
  await expect(tab(home, '부족 2')).toBeVisible();
});

test('오는 중 → 받음 → invoice 없이 받음 → 재고가 늘고 사라진다', async ({ home }) => {
  await toMail(home);
  await button(home, '이메일 보내기').click();
  await title(home, '가나상사에 보냈어요');
  await goHome(home);
  await tab(home, '오는 중 1').click();
  await button(home, '가나상사 받음').click();
  const sheet = home.getByRole('dialog', { name: '가나상사, 받은 개수' });
  await expect(sheet).toContainText('재고만 늘어요');
  await expect(sheet).toContainText('1박스');
  await expect(sheet.getByLabel('바삭 새우칩 1박스에 몇 개')).toHaveValue('20');
  await expect(sheet.getByText(/그때 이것도 넣었나요/)).toHaveCount(0);
  await button(sheet, '재고에 넣기').click();
  await expect(toast(home)).toContainText('바삭 새우칩 받음, 재고 23개');
  await expect(tab(home, '오는 중 0')).toBeVisible();
  await expect(home.getByText('기다리는 물건이 없어요.')).toBeVisible();
  expect((await found(home, '바삭 새우칩'))[0]!.stock).toBe(23);
  await button(home, '되돌리기').click();
  await expect(toast(home)).toContainText('바삭 새우칩 되돌림, 재고 3개');
  await expect(tab(home, '오는 중 1')).toBeVisible();
  expect((await found(home, '바삭 새우칩'))[0]!.stock).toBe(3);

  // The box holds 24, not 20.
  await button(home, '가나상사 받음').click();
  await sheet.getByLabel('바삭 새우칩 1박스에 몇 개').fill('24');
  await button(sheet, '재고에 넣기').click();
  await expect(toast(home)).toContainText('바삭 새우칩 받음, 재고 27개');
});

test('발주한 뒤에 재고를 셌으면, 온 물건도 넣어 셌는지 묻고 두 번 더하지 않는다', async ({ home }) => {
  await toMail(home);
  await button(home, '이메일 보내기').click();
  await title(home, '가나상사에 보냈어요');
  await setStock(home, '바삭 새우칩', 23);
  await look(home);
  await goHome(home);
  await tab(home, '오는 중 1').click();
  await button(home, '가나상사 받음').click();
  const sheet = home.getByRole('dialog', { name: '가나상사, 받은 개수' });
  await expect(sheet).toContainText('발주한 뒤에 재고를 고쳤어요. 그때 이것도 넣었나요?');
  await button(sheet, '재고에 넣기').click();
  await expect(sheet.getByRole('alert')).toHaveText('바삭 새우칩, 이미 재고에 넣었는지 골라 주세요.');
  await sheet.getByRole('radio', { name: '바삭 새우칩 넣었어요', exact: true }).click();
  await button(sheet, '재고에 넣기').click();
  await expect(toast(home)).toContainText('바삭 새우칩 받음, 재고 23개');
  await expect(tab(home, '오는 중 0')).toBeVisible();
});

test('받는 사이 다른 휴대폰이 재고를 세면, 그 자리에서 묻는다', async ({ home }) => {
  await toMail(home);
  await button(home, '이메일 보내기').click();
  await title(home, '가나상사에 보냈어요');
  await goHome(home);
  await tab(home, '오는 중 1').click();
  await button(home, '가나상사 받음').click();
  const sheet = home.getByRole('dialog', { name: '가나상사, 받은 개수' });
  await setStock(home, '바삭 새우칩', 23);
  await button(sheet, '재고에 넣기').click();
  await expect(sheet.getByRole('alert')).toHaveText('재고를 고칠 때 이 물건도 넣었는지 골라 주세요.');
  await sheet.getByRole('radio', { name: '바삭 새우칩 안 넣었어요' }).click();
  await button(sheet, '재고에 넣기').click();
  await expect(toast(home)).toContainText('바삭 새우칩 받음, 재고 43개');
});

test('덜 온 만큼은 남고, 안 온다는 것은 빼고, 품절이면 부족에 다시 뜬다', async ({ home }) => {
  await button(home, '바삭 새우칩 발주').click();
  await button(home, '1박스 더하기').click();
  await button(home, '전화로 시켰어요').click();
  await button(home.getByRole('dialog', { name: '전화로 시킴' }), '오는 중에 넣기').click();
  await button(home, '가나상사 받음').click();
  const sheet = home.getByRole('dialog', { name: '가나상사, 받은 개수' });
  await button(sheet, '바삭 새우칩 1박스 빼기').click();
  await button(sheet, '재고에 넣기').click();
  await expect(box(home, '가나상사')).toContainText(/바삭 새우칩.*1박스/s);
  expect((await found(home, '바삭 새우칩'))[0]!.stock).toBe(23);

  await setStock(home, '바삭 새우칩', 4);
  await button(home, '가나상사 받음').click();
  await expect(sheet).toContainText('1박스 기다리는 중');
  await button(sheet, '바삭 새우칩 안 와요').click();
  await button(home.getByRole('dialog', { name: '바삭 새우칩, 그만 기다릴까요?' }), '품절이래요').click();
  await expect(tab(home, '오는 중 0')).toBeVisible();
  await tab(home, '부족 3').click();
  await expect(row(home, '바삭 새우칩')).toContainText('지난번에 품절');
});

test('1박스에 몇 개인지 모르면 받을 때 묻는다', async ({ home }) => {
  await setStock(home, '초코 파이', 1);
  await look(home);
  await button(home, '초코 파이 발주').click();
  await expect(home.getByText('파는 곳을 아직 몰라요')).toBeVisible();
  await expect(button(home, '이대로 정하기')).toHaveCount(0);
  await button(home, '전화로 시켰어요').click();
  const phone = home.getByRole('dialog', { name: '전화로 시킴' });
  await button(phone, '오는 중에 넣기').click();
  await expect(phone.getByRole('alert')).toHaveText('어디에 시켰는지 골라 주세요.');
  await phone.getByRole('radio', { name: '다라유통' }).click();
  await button(phone, '오는 중에 넣기').click();
  await button(home, '다라유통 받음').click();
  const sheet = home.getByRole('dialog', { name: '다라유통, 받은 개수' });
  await button(sheet, '재고에 넣기').click();
  await expect(sheet.getByRole('alert')).toHaveText('초코 파이, 1박스에 몇 개인지 적어 주세요.');
  await sheet.getByLabel('초코 파이 1박스에 몇 개').fill('6');
  await button(sheet, '재고에 넣기').click();
  await expect(tab(home, '오는 중 0')).toBeVisible();
  expect((await found(home, '초코 파이'))[0]!.stock).toBe(7);
});

test('부족한 상품이 없으면 "부족한 상품이 없어요"', async ({ home }) => {
  for (const name of ['바삭 새우칩', '초코 막대과자', '얼큰 라면 큰사발']) await setStock(home, name, 50);
  await look(home);
  await expect(tab(home, '부족 0')).toBeVisible();
  await expect(home.getByText('부족한 상품이 없어요.')).toBeVisible();
  await expect(button(home, '한꺼번에 발주')).toHaveCount(0);
  await openMenu(home, '발주서');
  await expect(home.getByText('부족한 상품이 없어요.').last()).toBeVisible();
  await expect(button(home, '발주서 만들기')).toBeDisabled();
});

test('수량을 빨리 여러 번 눌러도 마지막 수가 저장된다. 뺀 것은 되돌릴 수 있다', async ({ home }) => {
  await toCart(home);
  const more = button(home, '바삭 새우칩 1박스 더하기');
  for (let i = 0; i < 6; i++) await more.click();
  await expect(box(home, '가나상사')).toContainText(/약 \$154\.00.*7박스/s);
  await home.waitForLoadState('networkidle');
  await home.reload();
  await expect(box(home, '가나상사')).toContainText('7박스');
  await button(home, '초코 막대과자 1박스 빼기').click();
  await expect(toast(home)).toContainText('초코 막대과자 뺐음');
  await expect(box(home, '다라유통')).toHaveCount(0);
  await button(home, '되돌리기').click();
  await expect(box(home, '다라유통')).toContainText('1박스');
});

test('보낸 다음에는 그 전에 고른 수량을 되돌릴 수 없다', async ({ home }) => {
  await toCart(home);
  await button(home, '바삭 새우칩 1박스 빼기').click();
  await button(home, '되돌리기').click();
  await button(home, '초코 막대과자 1박스 빼기').click();
  await expect(toast(home)).toContainText('초코 막대과자 뺐음');
  await button(box(home, '가나상사'), /이메일 확인하기$/).click();
  await button(home, '이메일 보내기').click();
  await title(home, '가나상사에 보냈어요');
  await expect(button(home, '되돌리기')).toHaveCount(0);
});

test('안 간 발주서의 상품을 다 빼면, 발주서도 지울 수 있다', async ({ home, baseURL }) => {
  await toMail(home);
  await breakMail(baseURL, 'fail');
  await button(home, '이메일 보내기').click();
  await expect(home.getByRole('alert')).toBeVisible();
  await button(home, '뒤로').click();
  await button(home, '바삭 새우칩 1박스 빼기').click();
  const company = box(home, '가나상사');
  await expect(company).toContainText(/바삭 새우칩.*1박스/s);
  // Sending the old order as it is could order something twice.
  await expect(button(company, '다시 보내기')).toHaveCount(0);
  await button(company, '발주 안 하기').click();
  await expect(box(home, '가나상사')).toHaveCount(0);
  await goHome(home);
  await expect(tab(home, '부족 3')).toBeVisible();
  await expect(button(home, /안 갔어요/)).toHaveCount(0);
});

test('메일이 안 되면 다른 방법으로 보냈다고 적을 수 있다', async ({ home, baseURL }) => {
  await toMail(home);
  await expect(button(home, '다른 방법으로 보냈어요')).toHaveCount(0);
  await breakMail(baseURL, 'fail');
  await button(home, '이메일 보내기').click();
  await expect(home.getByRole('alert')).toBeVisible();
  await button(home, '다른 방법으로 보냈어요').click();
  await title(home, '가나상사에 발주했어요');
  await goHome(home);
  await expect(tab(home, '오는 중 1')).toBeVisible();
  await tab(home, '부족 2').click();
  expect(await mails(baseURL)).toEqual([]);

  // The same from the order itself, when nothing of it is in the draft any more.
  await button(home, '한꺼번에 발주').click();
  await button(home, '발주서 만들기').click();
  await button(box(home, '다라유통'), /이메일 확인하기$/).click();
  await breakMail(baseURL, 'fail');
  await button(home, '이메일 보내기').click();
  await expect(home.getByRole('alert')).toBeVisible();
  await button(home, '뒤로').click();
  await button(home, '초코 막대과자 1박스 빼기').click();
  await button(box(home, '다라유통'), '다른 방법으로 시켰어요').click();
  await expect(toast(home)).toContainText('다라유통 발주함');
  await goHome(home);
  await expect(tab(home, '오는 중 2')).toBeVisible();
});

test('전화로 시킨 것을 답이 끊겨 다시 눌러도 한 번만 적힌다', async ({ home }) => {
  test.slow();
  await button(home, '바삭 새우칩 발주').click();
  await button(home, '전화로 시켰어요').click();
  const sheet = home.getByRole('dialog', { name: '전화로 시킴' });
  const heal = await loseAnswers(home, '**/api/orders');
  await button(sheet, '오는 중에 넣기').click();
  await expect(sheet.getByRole('alert')).toContainText('됐는지 확인 못 했어요', { timeout: 60_000 });
  await heal();
  await button(sheet, '오는 중에 넣기').click();
  await expect(tab(home, '오는 중 1')).toBeVisible();
  await expect(box(home, '가나상사')).toHaveCount(1);
});

test('고른 회사를 그 사이 거래 중지했으면, 같은 수량으로 다른 회사에 담고 한 번 알려 준다', async ({ home }) => {
  await pickElsewhere(home, '바삭 새우칩', 3);
  const company = (await call<SupplierRow[]>(home, 'GET', '/api/suppliers')).find((s) => s.name === '가나상사')!;
  await call(home, 'POST', `/api/suppliers/${company.id}/stop`);
  await look(home);
  await toCart(home);
  await expect(toast(home)).toContainText('거래 중지한 회사 대신 담았어요: 바삭 새우칩 (다라유통)');
  await expect(box(home, '다라유통')).toContainText(/바삭 새우칩.*3박스/s);
});

test('낱개로도 시키고, 수량은 적어 넣을 수도 있다', async ({ home, baseURL }) => {
  await button(home, '바삭 새우칩 발주').click();
  await button(home, '박스, 낱개로 바꾸기').click();
  await home.getByLabel('수량').fill('30');
  await expect(home.getByText('약 $33.00')).toBeVisible();
  await button(home, '이대로 정하기').click();
  await expect(row(home, '바삭 새우칩')).toContainText('30개');
  await button(home, '발주서 만들기').click();
  await button(box(home, '가나상사'), /이메일 확인하기$/).click();
  await button(home, '이메일 보내기').click();
  await title(home, '가나상사에 보냈어요');
  expect((await mails(baseURL))[0]!.text).toContain('30개');
});

test('부족하지 않은 상품도 상품 화면에서 담는다. 발주서에 같이 나오고, 산 기록에서 받는다', async ({ shop, baseURL }) => {
  await button(shop, /^라면과 국수/).click();
  await button(shop, /^얼큰 라면 120g/).click();
  await button(shop, '자세히').click();
  await button(shop, '발주하기').click();
  await expect(shop.getByRole('radio')).toHaveCount(2);
  await shop.getByRole('radio', { name: /^다라유통/ }).click();
  await button(shop, '이대로 정하기').click();
  await title(shop, '얼큰 라면');
  await expect(toast(shop)).toContainText('얼큰 라면 다라유통 1박스 담음');
  await openMenu(shop, '발주서');
  await expect(shop.getByText('따로 담은 1가지도 발주서에 들어가요.')).toBeVisible();
  await button(shop, '발주서 만들기').click();
  await expect(box(shop, '다라유통')).toContainText(/얼큰 라면.*초코 막대과자/s);
  await button(box(shop, '다라유통'), /이메일 확인하기$/).click();
  await button(shop, '이메일 보내기').click();
  await title(shop, '다라유통에 보냈어요');
  expect((await mails(baseURL))[0]!.text).toMatch(/1\. \S+  얼큰 라면  40\/120g  1박스/);

  await openMenu(shop, '재고');
  await button(shop, /^라면과 국수/).last().click();
  await button(shop, /^얼큰 라면 120g/).last().click();
  // It is ordered but not here yet, so it is not where it was bought last.
  const sheet = shop.getByRole('dialog', { name: '개수 고치기' });
  await expect(sheet).toContainText(/지난번 산 곳가나상사/);
  await button(shop, '자세히').click();
  const first = shop.getByTestId('bought').filter({ visible: true }).first();
  await expect(first).toContainText(/오늘.*다라유통.*1박스.*오는 중/s);
  await button(first, '받음').click();
  await button(shop.getByRole('dialog', { name: '다라유통, 받은 개수' }), '재고에 넣기').click();
  await expect(toast(shop)).toContainText('얼큰 라면 받음, 재고 124개');
  await expect(first).not.toContainText('오는 중');
  expect((await found(shop, '얼큰 라면')).map((p) => p.stock)).toContain(124);
});

test('그 사이 다른 휴대폰이 수량을 바꾸면 보내지 않고 다시 보여준다', async ({ home, baseURL }) => {
  await toMail(home);
  await home.evaluate(async () => {
    const headers = { authorization: `Bearer ${localStorage.getItem('token')}`, 'content-type': 'application/json', 'x-request-id': crypto.randomUUID() };
    const cart = await (await fetch('/api/cart', { headers })).json();
    const { productId, supplierItemId } = cart.suppliers.find((s: { supplier: string }) => s.supplier === '가나상사').lines[0];
    await fetch(`/api/cart/${productId}`, { method: 'PUT', headers, body: JSON.stringify({ supplierItemId, qty: 9, unit: 'box' }) });
  });
  const fresh = home.waitForResponse('**/api/orders/preview/**');
  await button(home, '이메일 보내기').click();
  await expect(home.getByRole('alert')).toHaveText('그 사이 담은 상품이 바뀌었어요. 다시 확인해 주세요.');
  await fresh;
  await expect(home.getByText('9박스').last()).toBeVisible();
  expect(await mails(baseURL)).toEqual([]);
});
