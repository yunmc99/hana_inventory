import type { Page } from '@playwright/test';
import { call, expect, expectReadable, found, test } from './fixtures';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const textbox = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const toast = (page: Page) => page.getByRole('status');
const NEW = '8800000000916';

async function scan(page: Page, code: string) {
  await button(page, '번호 직접 입력').click();
  await textbox(page, '바코드 번호').fill(code);
  await button(page, '찾기').click();
}
/** Opens the noodles, on one kind of them when it is given, and starts adding. */
async function add(page: Page, how: '바코드 스캔' | '바코드 없이 넣기', sub?: string) {
  await button(page, /^라면과 국수 2가지/).click();
  if (sub) await page.getByRole('tab', { name: sub }).click();
  await button(page, '상품 추가').click();
  await expect(heading(page, `${sub ? `라면과 국수, ${sub}` : '라면과 국수'}에 상품 추가`)).toBeVisible();
  await button(page, how).click();
}

test('처음 보는 바코드를 찍으면 보던 자리가 골라져 있고, 등록하면 보던 자리로 돌아와 하나 더 넣는다', async ({ shop }) => {
  await add(shop, '바코드 스캔', '국수와 당면');
  await expect(shop.getByText('국수와 당면에 추가하는 중')).toBeVisible();
  await scan(shop, NEW);
  await button(shop, '새 상품으로 등록').click();
  await expect(shop.getByText('보고 있던 곳으로 골라 뒀어요')).toBeVisible();
  // The name says it is a ramen. The place the person chose wins.
  await textbox(shop, '이름').fill('순한 라면');
  await expect(button(shop, '카테고리, 라면과 국수, 국수와 당면')).toBeVisible();
  await textbox(shop, '지금 개수').fill('20');
  await button(shop, '등록하고 20개 넣기').click();
  await expect(toast(shop)).toContainText('순한 라면 추가함');
  await expect(heading(shop, '라면과 국수 3가지')).toBeVisible();
  await expect(shop.getByRole('tab', { name: '국수와 당면' })).toHaveAttribute('aria-selected', 'true');
  await expect(shop.getByTestId('goods')).toHaveText([/순한 라면/]);
  await button(shop, '하나 더').click();
  await expect(shop.getByText('국수와 당면에 추가하는 중')).toBeVisible();
  await button(shop, '그만 추가하기').click();
  await expect(heading(shop, '라면과 국수 3가지')).toBeVisible();
});

test('다른 카테고리에 있는 상품이면 옮길지 묻고, 옮기면 보던 자리에 나온다', async ({ shop }) => {
  await add(shop, '바코드 스캔', '국수와 당면');
  await scan(shop, '8800000000312');
  const known = shop.getByRole('dialog', { name: '이미 있는 상품이에요' });
  await expect(known).toContainText('배 주스');
  await expect(known).toContainText('남은 개수 1,240개');
  await expect(known).toContainText(/지금 음료.*에 있어요/);
  await known.getByRole('button', { name: '그대로 두기' }).click();
  await expect(known).toHaveCount(0);
  await expect(shop.getByText('국수와 당면에 추가하는 중')).toBeVisible();

  await scan(shop, '8800000000312');
  await known.getByRole('button', { name: '라면과 국수, 국수와 당면으로 옮기기' }).click();
  await expect(toast(shop)).toContainText('배 주스 옮김');
  await expect(heading(shop, '라면과 국수 3가지')).toBeVisible();
  await expect(shop.getByTestId('goods')).toHaveText([/배 주스/]);
  await button(shop, '하나 더').click();
  await expect(shop.getByText('국수와 당면에 추가하는 중')).toBeVisible();
});

test('같은 카테고리의 다른 종류에 있어도 묻고, 이미 여기 있으면 그 상품을 연다', async ({ shop }) => {
  await add(shop, '바코드 스캔', '컵라면');
  await scan(shop, '8800000000213');
  await expect(shop.getByRole('dialog')).toContainText('지금 라면과 국수, 봉지라면에 있어요');
  await button(shop, '라면과 국수, 컵라면으로 옮기기').click();
  await expect(toast(shop)).toContainText('얼큰 라면 옮김');
  await button(shop, '하나 더').click();
  await scan(shop, '8800000000213');
  await expect(heading(shop, '얼큰 라면')).toBeVisible();
  await button(shop, '다음 스캔').click();
  await expect(shop.getByText('컵라면에 추가하는 중')).toBeVisible();
});

test('"전체"를 보고 있었으면 그 카테고리의 어느 종류에 있든 이미 있는 것이다', async ({ shop }) => {
  await add(shop, '바코드 스캔');
  await expect(shop.getByText('라면과 국수에 추가하는 중')).toBeVisible();
  await scan(shop, '8800000000220');
  await expect(heading(shop, '얼큰 라면 큰사발')).toBeVisible();
});

test('바코드 없이 넣으면 바로 새 상품이 열리고, 하나 더도 새 상품이다', async ({ shop }) => {
  await add(shop, '바코드 없이 넣기', '봉지라면');
  await expect(heading(shop, '새 상품')).toBeVisible();
  await textbox(shop, '이름').fill('손칼국수');
  await button(shop, '등록하기').click();
  await expect(toast(shop)).toContainText('손칼국수 추가함');
  await expect(shop.getByTestId('goods')).toHaveCount(3);
  await button(shop, '하나 더').click();
  await expect(heading(shop, '새 상품')).toBeVisible();
  await expect(button(shop, '카테고리, 라면과 국수, 봉지라면')).toBeVisible();
  await expect(textbox(shop, '이름')).toHaveValue('');
});

test('카메라에서도 바코드 없는 상품을 넣을 수 있고, 있는 상품에 묶은 뒤에도 이어서 찍는다', async ({ shop }) => {
  await add(shop, '바코드 스캔', '봉지라면');
  await button(shop, '바코드 없음').click();
  await textbox(shop, '이름').fill('손칼국수');
  await button(shop, '등록하기').click();
  await button(shop, '하나 더').click();
  await scan(shop, NEW);
  await button(shop, '있는 상품에 묶기').click();
  await shop.getByRole('searchbox', { name: '상품 찾기' }).fill('얼큰 라면');
  await button(shop, '얼큰 라면 120g 84개').click();
  await button(shop, '묶기').click();
  await expect(heading(shop, '얼큰 라면')).toBeVisible();
  await button(shop, '다음 스캔').click();
  await expect(shop.getByText('봉지라면에 추가하는 중')).toBeVisible();
});

test('다른 카테고리에 있는 상품에 묶으면, 묶은 다음 여기로 옮길지 묻는다', async ({ shop }) => {
  const bind = async (code: string) => {
    await scan(shop, code);
    await button(shop, '있는 상품에 묶기').click();
    await shop.getByRole('searchbox', { name: '상품 찾기' }).fill('배 주스');
    await button(shop, /^배 주스/).click();
    await button(shop, '묶기').click();
    await expect(shop.getByRole('dialog', { name: '이미 있는 상품이에요' })).toContainText('지금 음료, 탄산과 주스에 있어요');
  };
  await add(shop, '바코드 스캔', '봉지라면');
  await bind(NEW);
  await button(shop, '그대로 두기').click();
  await expect(heading(shop, '배 주스')).toBeVisible();
  await button(shop, '다음 스캔').click();
  await bind('8800000000923');
  await button(shop, '라면과 국수, 봉지라면으로 옮기기').click();
  await expect(toast(shop)).toContainText('배 주스 옮김');
  await expect(heading(shop, '라면과 국수 3가지')).toBeVisible();
  await button(shop, '하나 더').click();
  await expect(shop.getByText('봉지라면에 추가하는 중')).toBeVisible();
});

test('카테고리가 없는 상품들을 볼 때는 추가가 없고 여러 개 고르기만 있다', async ({ shop }) => {
  const [pie] = await found(shop, '초코 파이');
  await call(shop, 'PATCH', `/api/products/${pie!.id}`, { categoryId: null, sub: '' });
  await shop.reload();
  await button(shop, /^카테고리 없음 1가지/).click();
  await expectReadable(shop.getByRole('button', { name: '여러 개 고르기' }));
  await expect(button(shop, '상품 추가')).toHaveCount(0);
});
