import type { Locator, Page } from '@playwright/test';
import { expect, openMenu, test } from './fixtures';

test.use({ more: 'order' });

const button = (at: Page | Locator, name: string | RegExp) => at.getByRole('button', { name, exact: typeof name === 'string' });
const title = (page: Page, name: string) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
const toast = (page: Page) => page.getByRole('status').last();
const box = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}(,|$)`) });
const item = (page: Page, name: string) => page.getByTestId('item').filter({ hasText: name, visible: true });
const deals = (page: Page) => page.getByTestId('deal').filter({ visible: true });

async function open(page: Page, name: string) {
  await openMenu(page, '거래처');
  await title(page, '거래처 5');
  await box(page, name).click();
  await title(page, name);
}

test('목록은 종이 박스이고, 누르면 산 상품과 지난 거래가 나온다', async ({ home }) => {
  await openMenu(home, '거래처');
  await title(home, '거래처 5');
  await expect(box(home, '사아상회')).toContainText('이메일 없음');
  await expect(box(home, '가나상사')).toContainText(/월 \d+일 입고/);
  await box(home, '가나상사').click();
  await title(home, '가나상사');
  await expect(home.getByText('order@gana.example')).toBeVisible();
  await expect(home.getByText('한글로 보냄')).toBeVisible();
  await expect(home.getByRole('tab', { name: '산 상품 2' })).toHaveAttribute('aria-selected', 'true');
  // Two goods are seen at a glance.
  await expect(home.getByLabel('이 회사 상품 찾기')).toHaveCount(0);
  await expect(item(home, '바삭 새우칩')).toContainText('$1.10');

  await home.getByRole('tab', { name: '지난 거래' }).click();
  await expect(deals(home)).toHaveCount(2);
  await expect(deals(home).first()).toContainText(/월 \d+일.*입고 1가지/s);
  await expect(deals(home).first()).not.toContainText('바삭 새우칩');
  await deals(home).first().getByRole('button').click();
  await expect(deals(home).first()).toContainText(/바삭 새우칩.*\$1\.10/s);
});

test('발주한 거래처는 "오는 중"이 나오고, 지난 거래에 발주가 있다', async ({ home }) => {
  await button(home, '바삭 새우칩 발주').click();
  await button(home, '전화로 시켰어요').click();
  await button(home.getByRole('dialog', { name: '전화로 시킴' }), '오는 중에 넣기').click();
  await openMenu(home, '거래처');
  await expect(box(home, '가나상사')).toContainText('오는 중 1가지');
  await box(home, '가나상사').click();
  await home.getByRole('tab', { name: '지난 거래' }).click();
  await expect(deals(home).first()).toContainText(/오늘.*발주 1가지.*오는 중/s);
  await deals(home).first().getByRole('button').click();
  await expect(deals(home).first()).toContainText(/바삭 새우칩.*1박스/s);
});

test('거래처 추가: 이름만 넣고 저장 → 목록에 "이메일 없음"', async ({ home }) => {
  await openMenu(home, '거래처');
  await button(home, '거래처 추가').click();
  await button(home, '저장').click();
  await expect(home.getByRole('alert')).toHaveText('이름을 적어 주세요.');
  await home.getByLabel('이름').fill('가나 상사');
  await button(home, '저장').click();
  await expect(home.getByRole('alert')).toHaveText('이미 있는 거래처예요.');
  await home.getByLabel('이름').fill('아자무역');
  await button(home, '저장').click();
  await title(home, '거래처 6');
  await expect(toast(home)).toContainText('아자무역 추가함');
  await expect(box(home, '아자무역')).toContainText('이메일 없음');
  await button(home, '되돌리기').click();
  await title(home, '거래처 5');
});

test('고치다가 뒤로 가면 "고친 내용 버림"과 되돌리기', async ({ home }) => {
  await open(home, '가나상사');
  await button(home, '고치기').click();
  await home.getByLabel('전화').fill('303-555-0142');
  await button(home, '뒤로').click();
  await title(home, '가나상사');
  await expect(toast(home)).toContainText('고친 내용 버림');
  await expect(home.getByText('303-555-0142')).toHaveCount(0);
  await button(home, '되돌리기').click();
  await expect(home.getByLabel('전화')).toHaveValue('303-555-0142');
  await button(home, '저장').click();
  await title(home, '가나상사');
  await expect(home.getByText('303-555-0142')).toBeVisible();
  await expect(toast(home)).toContainText('저장함');
  await button(home, '되돌리기').click();
  await expect(home.getByText('303-555-0142')).toHaveCount(0);
});

test('아무것도 안 고치고 뒤로 가면 아무 말도 안 한다', async ({ home }) => {
  await open(home, '가나상사');
  await button(home, '고치기').click();
  await expect(home.getByLabel('이메일', { exact: true })).toHaveValue('order@gana.example');
  await button(home, '뒤로').click();
  await title(home, '가나상사');
  await expect(home.getByText('고친 내용 버림')).toHaveCount(0);
});

test('최소 주문과 배송비, 영어 이메일을 넣으면 거래처와 발주서에 나온다', async ({ home }) => {
  await open(home, '가나상사');
  await button(home, '고치기').click();
  await home.getByRole('radio', { name: '영어' }).click();
  await home.getByLabel('최소 주문').fill('300');
  await home.getByLabel('배송비').fill('스물');
  await button(home, '저장').click();
  await expect(home.getByRole('alert')).toHaveText('배송비는 숫자로 적어 주세요.');
  await home.getByLabel('배송비').fill('25');
  await home.getByLabel('메모').fill('화요일에 배송');
  await button(home, '저장').click();
  await expect(home.getByText('영어로 보냄')).toBeVisible();
  await expect(home.getByText('최소 주문 $300.00, 배송비 $25.00')).toBeVisible();
  await expect(home.getByText('화요일에 배송')).toBeVisible();
  await openMenu(home, '발주서');
  await button(home, '발주서 만들기').click();
  await expect(home.getByText('최소 주문까지 $278.00 모자라요. 배송비 $25.00')).toBeVisible();
  await button(home, '가나상사 이메일 확인하기').click();
  await expect(home.getByText('하나마트 purchase order', { exact: false })).toBeVisible();
});

test('거래 중지: 이 회사에서만 사는 상품 수를 먼저 보여주고, 중지하면 발주 비교에서 사라진다', async ({ home }) => {
  await open(home, '사아상회');
  await button(home, '이메일 넣기').click();
  await button(home, '이 회사와 거래 중지').click();
  const ask = home.getByRole('dialog', { name: '사아상회, 거래를 중지할까요?' });
  await expect(ask).toContainText('이 회사에서만 사는 상품: 얼큰 라면 큰사발');
  await button(ask, '거래 중지').click();
  await title(home, '거래처 4');
  await expect(toast(home)).toContainText('사아상회 거래 중지함');
  await expect(home.getByRole('heading', { name: '거래 중지 1' })).toBeVisible();

  await openMenu(home, '대시보드');
  await button(home, '얼큰 라면 큰사발 발주').click();
  await expect(home.getByText('파는 곳을 아직 몰라요')).toBeVisible();
  await button(home, '전화로 시켰어요').click();
  await expect(home.getByRole('dialog').getByRole('radio')).toHaveCount(4);
  await button(home, '닫기').click();

  await openMenu(home, '거래처');
  await box(home, '사아상회').click();
  await expect(home.getByText('발주할 때 안 나와요')).toBeVisible();
  await button(home, '다시 거래하기').click();
  await expect(home.getByText('발주할 때 안 나와요')).toHaveCount(0);
  await openMenu(home, '대시보드');
  await button(home, '얼큰 라면 큰사발 발주').click();
  await expect(home.getByRole('radio', { name: /^사아상회/ })).toBeChecked();
});

test('산 상품을 상품코드로 찾고, 1박스 가격을 고치면 개당 가격이 같이 바뀐다', async ({ home }) => {
  await open(home, '자차푸드');
  const find = home.getByLabel('이 회사 상품 찾기');
  await find.fill('bag3');
  await expect(home.getByTestId('item')).toHaveCount(1);
  await expect(item(home, '영수증 종이')).toContainText(/상품코드 BAG3.*가격 모름/s);
  await find.fill('없는 것');
  await expect(home.getByText('이 회사에서 산 적이 없는 상품이에요.')).toBeVisible();
  await find.fill('주스');
  await expect(item(home, '배 주스')).toContainText('$0.60');

  await item(home, '배 주스').click();
  const sheet = home.getByRole('dialog', { name: '배 주스, 가격 고치기' });
  await expect(sheet.getByLabel('1박스 가격')).toHaveValue('43.20');
  await sheet.getByLabel('1박스 가격').fill('');
  await button(sheet, '저장').click();
  await expect(sheet.getByRole('alert')).toHaveText('1박스 가격을 적어 주세요.');
  await sheet.getByLabel('1박스 가격').fill('36');
  await expect(sheet).toContainText('개당 $0.50');
  await sheet.getByLabel('1박스에 몇 개').fill('24');
  await expect(sheet).toContainText('개당 $1.50');
  await button(sheet, '저장').click();
  await expect(toast(home)).toContainText('배 주스 가격 고침');
  await expect(item(home, '배 주스')).toContainText(/오늘.*1박스 \$36\.00.*\$1\.50/s);
  await button(home, '되돌리기').click();
  await expect(item(home, '배 주스')).toContainText('$0.60');
});

test('발주서에서 이메일을 넣으면 바로 이메일로 보낼 수 있다', async ({ home }) => {
  await button(home, '한꺼번에 발주').click();
  await button(home, '발주서 만들기').click();
  await button(home, '사아상회 내용 확인하기').click();
  await button(home, '이메일 넣기').click();
  await home.getByLabel('이메일', { exact: true }).fill('order@saa');
  await button(home, '저장').click();
  await expect(home.getByRole('alert')).toContainText('이메일 주소를 다시 봐 주세요.');
  await home.getByLabel('이메일', { exact: true }).fill('order@saa.example');
  await button(home, '저장').click();
  await title(home, '사아상회 이메일');
  await button(home, '이메일 보내기').click();
  await title(home, '사아상회에 보냈어요');
});

test('전화로 시킨 곳이 목록에 없으면 그 자리에서 추가한다', async ({ home }) => {
  await button(home, '바삭 새우칩 발주').click();
  await button(home, '전화로 시켰어요').click();
  const sheet = home.getByRole('dialog', { name: '전화로 시킴' });
  await button(sheet, '거래처 추가').click();
  await sheet.getByLabel('새 거래처 이름').fill('아자무역');
  await button(sheet, '추가').click();
  await expect(sheet.getByRole('radio', { name: '아자무역' })).toBeChecked();
  await button(sheet, '오는 중에 넣기').click();
  await expect(home.getByRole('heading', { name: '아자무역' })).toBeVisible();
});
