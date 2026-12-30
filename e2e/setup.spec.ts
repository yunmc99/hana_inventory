import type { Locator, Page } from '@playwright/test';
import { expect, openSettings, signIn, test } from './fixtures';

test.use({ more: 'alike' });

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const row = (page: Page, name: string) => page.getByRole('checkbox', { name: new RegExp(`^${name},`) });
const line = (page: Page, name: string) => page.getByTestId('to-count').and(page.getByLabel(name, { exact: true }));
const box = (page: Page) => page.getByLabel('센 개수');
const chosen = (rows: Locator) => rows.evaluateAll((all) => all.filter((x) => x.getAttribute('aria-checked') === 'true').length);

test.describe('같은 상품 묶기', () => {
  test('다른 줄을 빼고 묶기 → 되돌리기 → 다시 묶기 → 따로 두기 → "다 묶었어요"', async ({ shop }) => {
    await openSettings(shop, '같은 상품 묶기, 2개 남음');
    await expect(shop.getByRole('heading', { name: '모두 매콤 우동이에요?' })).toBeVisible();
    await expect(row(shop, '매콤 우동')).toContainText('가나상사');
    // Another size starts out of the group, and one press brings it in or out.
    await expect(row(shop, '매콤 우동 컵')).toContainText('규격 다름');
    await expect(row(shop, '매콤 우동 컵')).not.toBeChecked();
    await row(shop, '매콤 우동 컵').click();
    await expect(button(shop, '3개를 하나로 묶기')).toBeVisible();
    await row(shop, '매콤 우동 컵').click();
    await button(shop, '2개를 하나로 묶기').click();
    await expect(shop.getByRole('status')).toContainText('매콤 우동 2개 묶음');
    await expect(shop.getByRole('heading', { name: '모두 레몬 탄산이에요?' })).toBeVisible();
    await expect(shop.getByRole('banner').getByText('1개 남음')).toBeVisible();

    await button(shop, '되돌리기').click();
    await expect(shop.getByRole('heading', { name: '모두 매콤 우동이에요?' })).toBeVisible();
    await button(shop, '2개를 하나로 묶기').click();

    await expect(shop.getByRole('heading', { name: '모두 레몬 탄산이에요?' })).toBeVisible();
    await row(shop, '레몬 탄산수').click();
    await row(shop, '레몬 탄산 제로').click();
    await expect.poll(() => chosen(shop.getByRole('checkbox'))).toBe(1);
    await button(shop, '따로 두기').click();
    await expect(shop.getByRole('status')).toContainText('레몬 탄산 따로 둠');
    await expect(shop.getByRole('heading', { name: '다 묶었어요' })).toBeVisible();
    await button(shop, '설정으로').last().click();
    await expect(button(shop, '같은 상품 묶기, 다 했어요')).toBeVisible();
    await expect(button(shop, '첫 재고 확인, 4가지 남음')).toBeVisible();
  });

  test('따로 둔 것도 되돌릴 수 있다', async ({ shop }) => {
    await openSettings(shop, '같은 상품 묶기');
    await row(shop, '매콤 우동 멀티').click();
    await button(shop, '따로 두기').click();
    await expect(shop.getByRole('heading', { name: '모두 레몬 탄산이에요?' })).toBeVisible();
    await button(shop, '되돌리기').click();
    await expect(shop.getByRole('heading', { name: '모두 매콤 우동이에요?' })).toBeVisible();
  });

  test('나중에를 누르면 맨 뒤로 가고, 남은 것이 하나면 설정으로 돌아간다', async ({ shop }) => {
    await openSettings(shop, '같은 상품 묶기');
    await button(shop, '나중에').click();
    await expect(shop.getByRole('heading', { name: '모두 레몬 탄산이에요?' })).toBeVisible();
    await expect(shop.getByRole('banner').getByText('2개 남음')).toBeVisible();
    await row(shop, '레몬 탄산 제로').click();
    await button(shop, '2개를 하나로 묶기').click();
    await expect(shop.getByRole('heading', { name: '모두 매콤 우동이에요?' })).toBeVisible();
    await button(shop, '나중에').click();
    await expect(button(shop, '같은 상품 묶기, 1개 남음')).toBeVisible();
  });

  test('둘 다 센 상품을 묶을 때는 "합치면 20개"가 먼저 보이고, 안 센 것이 있으면 안 보인다', async ({ shop }) => {
    await openSettings(shop, '같은 상품 묶기');
    await expect(shop.getByText(/합치면/)).toHaveCount(0);
    await button(shop, '나중에').click();
    await expect(shop.getByRole('heading', { name: '모두 레몬 탄산이에요?' })).toBeVisible();
    await expect(shop.getByText(/합치면/)).toHaveCount(0);
    await expect(shop.getByText('안 센 상품이 있어서 묶은 뒤에 다시 세어야 해요')).toBeVisible();
    await row(shop, '레몬 탄산 제로').click();
    await expect(shop.getByText('합치면 20개예요')).toBeVisible();
    await button(shop, '2개를 하나로 묶기').click();
    await expect(shop.getByRole('status')).toContainText('레몬 탄산 2개 묶음');
    await button(shop, '메뉴 열기').click();
    await shop.getByRole('link', { name: '재고' }).click();
    await button(shop, /^음료/).click();
    await expect(button(shop, '레몬 탄산 355ml 20개')).toBeVisible();
  });
});

test.describe('첫 재고 확인', () => {
  const pick = async (page: Page, category: string) => {
    await button(page, /^카테고리 바꾸기/).click();
    await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${category}`) }).click();
  };

  test('12를 넣고 "12개 저장" → 다음 상품으로 넘어가고 남은 수가 1 준다', async ({ shop }) => {
    await openSettings(shop, '첫 재고 확인, 5가지 남음');
    await expect(shop.getByText('14가지 중 9가지 확인')).toBeVisible();
    await expect(button(shop, '카테고리 바꾸기, 과자 1가지 남음')).toBeVisible();
    await pick(shop, '라면과 국수');
    await expect(button(shop, '카테고리 바꾸기, 라면과 국수 3가지 남음')).toBeVisible();
    await expect(line(shop, '매콤 우동 480g 아직 안 셈')).toHaveAttribute('aria-selected', 'true');
    await box(shop).fill('12');
    await expect(line(shop, '매콤 우동 480g 아직 안 셈')).toContainText('1박스 4개, 1박스에 8개');
    await button(shop, '12개 저장').click();
    await expect(line(shop, '매콤 우동 480g 12개')).toBeVisible();
    await expect(line(shop, '매콤 우동 멀티 480g 아직 안 셈')).toHaveAttribute('aria-selected', 'true');
    await expect(button(shop, '카테고리 바꾸기, 라면과 국수 2가지 남음')).toBeVisible();
    await expect(shop.getByText('14가지 중 10가지 확인')).toBeVisible();
    // The keys stay up for the next number.
    await expect(box(shop)).toBeFocused();
    await expect(box(shop)).toHaveValue('');
  });

  test('와이파이가 느려도 바로 다음 상품을 적고, 저장 못 한 것은 다시 안 센 것으로 돌아온다', async ({ shop }) => {
    await openSettings(shop, '첫 재고 확인');
    await pick(shop, '라면과 국수');
    let answer = () => {};
    const slow = new Promise<void>((done) => (answer = done));
    let first = true;
    await shop.route('**/api/products/*/stock', async (route) => {
      if (route.request().postData() === '{"set":7}') return route.abort();
      if (first) await slow;
      first = false;
      await route.continue();
    });
    await box(shop).fill('12');
    await button(shop, '12개 저장').click();
    await expect(line(shop, '매콤 우동 멀티 480g 아직 안 셈')).toHaveAttribute('aria-selected', 'true');
    await box(shop).fill('3');
    answer();
    await expect(shop.getByText('14가지 중 10가지 확인')).toBeVisible();
    // The answer for the first product leaves the number for the second alone.
    await expect(box(shop)).toHaveValue('3');
    await box(shop).fill('7');
    await button(shop, '7개 저장').click();
    await expect(line(shop, '매콤 우동 컵 86g 아직 안 셈')).toHaveAttribute('aria-selected', 'true');
    await expect(shop.getByText('매콤 우동 멀티 됐는지 확인 못 했어요')).toBeVisible();
    await expect(line(shop, '매콤 우동 멀티 480g 아직 안 셈')).toBeVisible();
  });

  test('빈 칸이면 저장되지 않고, 0은 저장된다. 박스로도 더한다', async ({ shop }) => {
    await openSettings(shop, '첫 재고 확인');
    await pick(shop, '라면과 국수');
    await expect(button(shop, '몇 개 있는지 넣어 주세요')).toBeDisabled();
    await box(shop).fill('3개');
    await expect(shop.getByRole('alert')).toHaveText('개수는 숫자로만 넣어 주세요');
    await expect(button(shop, '몇 개 있는지 넣어 주세요')).toBeDisabled();
    await box(shop).fill('0');
    await button(shop, '0개 저장').click();
    await expect(line(shop, '매콤 우동 480g 0개')).toBeVisible();
    await button(shop, '1박스 더하기').click();
    await button(shop, '1박스 더하기').click();
    await button(shop, '1개 빼기').click();
    await button(shop, '15개 저장').click();
    await expect(line(shop, '매콤 우동 멀티 480g 15개')).toBeVisible();
  });

  test('나갔다 들어와도 이어서 하고, 이미 센 상품을 누르면 고칠 수 있다', async ({ shop }) => {
    await openSettings(shop, '첫 재고 확인');
    await pick(shop, '라면과 국수');
    await box(shop).fill('12');
    await button(shop, '12개 저장').click();
    await expect(line(shop, '매콤 우동 480g 12개')).toBeVisible();
    await button(shop, '설정으로').click();
    await button(shop, '첫 재고 확인, 4가지 남음').click();
    await expect(button(shop, '카테고리 바꾸기, 라면과 국수 2가지 남음')).toBeVisible();
    await expect(line(shop, '매콤 우동 멀티 480g 아직 안 셈')).toHaveAttribute('aria-selected', 'true');
    await line(shop, '매콤 우동 480g 12개').click();
    await shop.getByLabel('지금 개수').fill('10');
    await button(shop, '개수 저장').click();
    await expect(line(shop, '매콤 우동 480g 10개')).toBeVisible();
    await line(shop, '매콤 우동 컵 86g 아직 안 셈').click();
    await expect(line(shop, '매콤 우동 컵 86g 아직 안 셈')).toHaveAttribute('aria-selected', 'true');
  });

  const scan = async (page: Page, code: string) => {
    await button(page, '스캔').click();
    await button(page, '번호 직접 입력').click();
    await page.getByLabel('바코드 번호').fill(code);
    await button(page, '찾기').click();
  };

  test('스캔한 상품이 다른 카테고리여도 그 상품으로 간다. 이미 센 상품이면 고치는 창이 열린다', async ({ shop }) => {
    await openSettings(shop, '첫 재고 확인');
    await scan(shop, '8800000000329');
    await expect(button(shop, '카테고리 바꾸기, 음료 1가지 남음')).toBeVisible();
    await expect(line(shop, '레몬 탄산 제로 355ml 아직 안 셈')).toHaveAttribute('aria-selected', 'true');
    await scan(shop, '8800000000114');
    await expect(button(shop, '카테고리 바꾸기, 과자 1가지 남음')).toBeVisible();
    await expect(shop.getByRole('dialog', { name: '개수 고치기' })).toContainText('바삭 새우칩');
  });

  test('처음 보는 바코드면 새 상품으로 등록하러 갈 수 있다', async ({ shop }) => {
    await openSettings(shop, '첫 재고 확인');
    await scan(shop, '8800000009995');
    await expect(shop.getByRole('heading', { name: '처음 보는 바코드예요' })).toBeVisible();
    await button(shop, '새 상품으로 등록').click();
    await shop.getByLabel('이름', { exact: true }).fill('새로 온 과자');
    await shop.getByLabel('지금 개수').fill('6');
    await button(shop, '등록하고 6개 넣기').click();
    // Back on the list, ready for the next one.
    await expect(shop.getByRole('heading', { name: '첫 재고 확인' })).toBeVisible();
    await expect(shop.getByText('15가지 중 10가지 확인')).toBeVisible();
  });

  test('방금 등록한 상품을 스캔하면 목록이 늦게 와도 그 상품을 센다', async ({ shop }) => {
    await openSettings(shop, '첫 재고 확인');
    await pick(shop, '라면과 국수');
    await expect(line(shop, '매콤 우동 480g 아직 안 셈')).toBeVisible();
    await pick(shop, '음료');
    await scan(shop, '8800000009995');
    await button(shop, '새 상품으로 등록').click();
    await shop.getByLabel('이름', { exact: true }).fill('해물 라면');
    await button(shop, '등록하기').click();
    await expect(shop.getByRole('heading', { name: '첫 재고 확인' })).toBeVisible();
    await shop.route('**/api/products?*', async (route) => {
      await new Promise((done) => setTimeout(done, 700));
      await route.continue();
    });
    await scan(shop, '8800000009995');
    await expect(button(shop, /^카테고리 바꾸기, 라면과 국수/)).toBeVisible();
    // Nothing is up for counting until the list knows the product that was scanned.
    await expect(box(shop)).toHaveCount(0);
    await expect(line(shop, '해물 라면 아직 안 셈')).toHaveAttribute('aria-selected', 'true');
    await box(shop).fill('9');
    await button(shop, '9개 저장').click();
    await expect(line(shop, '해물 라면 9개')).toBeVisible();
    await expect(line(shop, '매콤 우동 480g 아직 안 셈')).toBeVisible();
  });

  test('다른 휴대폰이 먼저 세어도 내가 적던 숫자가 다음 상품에 들어가지 않는다', async ({ shop, browser, baseURL }) => {
    const other = await (await browser.newContext({ baseURL })).newPage();
    await signIn(other);
    for (const page of [shop, other]) {
      await openSettings(page, '첫 재고 확인');
      await pick(page, '라면과 국수');
    }
    await box(shop).fill('12');
    await box(other).fill('5');
    await button(other, '5개 저장').click();
    await expect(line(other, '매콤 우동 480g 5개')).toBeVisible();
    await shop.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
    await expect(line(shop, '매콤 우동 480g 5개')).toHaveAttribute('aria-selected', 'true');
    await button(shop, '12개 저장').click();
    await expect(line(shop, '매콤 우동 480g 12개')).toBeVisible();
    await expect(line(shop, '매콤 우동 멀티 480g 아직 안 셈')).toHaveAttribute('aria-selected', 'true');
    await other.context().close();
  });

  test('카테고리를 다 세면 다음 카테고리로 가고, 모두 세면 끝난다', async ({ shop }) => {
    await openSettings(shop, '첫 재고 확인');
    const save = async (n: number) => {
      await box(shop).fill(String(n));
      await button(shop, `${n}개 저장`).click();
    };
    await save(1);
    await button(shop, '다음, 라면과 국수 3가지').click();
    for (const n of [2, 3, 4]) await save(n);
    await button(shop, '다음, 음료 1가지').click();
    await save(5);
    await expect(shop.getByRole('heading', { name: '재고를 다 확인했어요' })).toBeVisible();
    await button(shop, '설정으로').last().click();
    await expect(button(shop, '첫 재고 확인, 다 했어요')).toBeVisible();
  });
});
