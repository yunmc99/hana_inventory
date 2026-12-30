import type { Page } from '@playwright/test';
import { call, expect, expectReadable, found, orderByPhone, test } from './fixtures';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const dialog = (page: Page) => page.getByRole('dialog');
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const goods = (page: Page, name: string | RegExp) => page.getByRole('checkbox', { name });
const toast = (page: Page) => page.getByRole('status');

/** Opens the snacks and starts choosing. */
async function pick(page: Page, ...names: string[]) {
  await button(page, /^과자 5가지/).click();
  await button(page, '여러 개 고르기').click();
  await expect(heading(page, '상품을 누르세요')).toBeVisible();
  for (const name of names) await goods(page, name).click();
}

test('여럿을 골라 다른 카테고리로 옮기고 되돌린다', async ({ shop }) => {
  await pick(shop, '바삭 새우칩', '바삭 감자칩', '초코 파이');
  await expect(heading(shop, '3가지 고름')).toBeVisible();
  await goods(shop, '초코 파이').click();
  await expect(goods(shop, '초코 파이')).not.toBeChecked();
  await expect(goods(shop, '바삭 새우칩')).toBeChecked();
  await button(shop, '옮기기').click();
  await expect(heading(shop, '2가지를 어디로 옮길까요?')).toBeVisible();
  await dialog(shop).getByRole('button', { name: /^음료/ }).click();
  await dialog(shop).getByRole('button', { name: '커피와 차' }).click();
  await expect(toast(shop)).toContainText('2가지를 음료로 옮김');
  await expect(heading(shop, '과자 3가지')).toBeVisible();
  await button(shop, '되돌리기').click();
  await expect(heading(shop, '과자 5가지')).toBeVisible();
  await shop.getByRole('tab', { name: '스낵' }).click();
  await expect(shop.getByTestId('goods')).toHaveText([/바삭 새우칩/, /바삭 감자칩/]);
});

test('여기서 종류만 바꾸고, 종류를 정하지 않을 수도 있다', async ({ shop }) => {
  await pick(shop, '초코 파이', '포도 젤리');
  await button(shop, '옮기기').click();
  await dialog(shop).getByRole('button', { name: '여기서 종류만 바꾸기' }).click();
  await dialog(shop).getByRole('button', { name: '초콜릿' }).click();
  await expect(toast(shop)).toContainText('2가지를 초콜릿으로 옮김');
  await shop.getByRole('tab', { name: '초콜릿' }).click();
  await expect(shop.getByTestId('goods')).toHaveCount(3);

  await button(shop, '여러 개 고르기').click();
  await button(shop, '전부 고르기').click();
  await button(shop, '옮기기').click();
  await dialog(shop).getByRole('button', { name: '여기서 종류만 바꾸기' }).click();
  await dialog(shop).getByRole('button', { name: '정하지 않음' }).click();
  await expect(toast(shop)).toContainText('3가지 종류를 비움');
  await expect(shop.getByText('아직 상품이 없어요')).toBeVisible();
});

test('종류를 바꾸거나 찾는 동안에도 고른 것은 남고, 전부 고르기는 보이는 것만 고른다', async ({ shop }) => {
  await pick(shop, '초코 파이');
  await shop.getByRole('tab', { name: '스낵' }).click();
  await button(shop, '전부 고르기').click();
  await expect(heading(shop, '3가지 고름')).toBeVisible();
  await expect(button(shop, '스캔')).toHaveCount(0);
  await shop.getByRole('searchbox', { name: '상품 찾기' }).fill('배 주스');
  await goods(shop, '배 주스').click();
  await expect(heading(shop, '4가지 고름')).toBeVisible();
  await button(shop, '지우기').click();
  await button(shop, '전부 빼기').click();
  await expect(heading(shop, '2가지 고름')).toBeVisible();
  await button(shop, '그만 고르기').click();
  await expect(heading(shop, '과자 5가지')).toBeVisible();
  await button(shop, '여러 개 고르기').click();
  await expect(heading(shop, '상품을 누르세요')).toBeVisible();
  for (const name of ['옮기기', '판매 중지', '완전 삭제']) await expect(button(shop, name)).toBeDisabled();
});

test('여럿을 판매 중지하고 되돌린다', async ({ shop }) => {
  await pick(shop, '바삭 새우칩', '포도 젤리');
  await button(shop, '판매 중지').click();
  await expect(heading(shop, '2가지 판매를 중지할까요?')).toBeVisible();
  await expect(dialog(shop)).toContainText('설정의 “판매 중지한 상품”에서 되살릴 수 있어요.');
  await dialog(shop).getByRole('button', { name: '판매 중지' }).click();
  await expect(toast(shop)).toContainText('2가지 판매 중지함');
  await expect(heading(shop, '과자 3가지')).toBeVisible();
  await button(shop, '되돌리기').click();
  await expect(heading(shop, '과자 5가지')).toBeVisible();
});

test('완전 삭제: 지워질 것과 기록이 있어 못 지우는 것을 나눠 보여주고, 못 지우는 것은 판매 중지한다', async ({ shop }) => {
  await orderByPhone(shop, '바삭 새우칩');
  await pick(shop, '바삭 새우칩', '바삭 감자칩', '포도 젤리');
  await button(shop, '완전 삭제').click();
  await expect(heading(shop, '2가지를 완전히 지울까요?')).toBeVisible();
  await expect(dialog(shop)).toContainText('바삭 감자칩 60g64개 남아 있음');
  await expect(dialog(shop)).toContainText('바삭 새우칩 75g발주 1번');
  await expect(dialog(shop).getByRole('checkbox', { name: '이 1가지는 판매 중지할게요' })).toBeChecked();
  await dialog(shop).getByRole('button', { name: '2가지 완전 삭제' }).click();
  await expect(toast(shop)).toContainText('2가지 지움, 1가지 판매 중지함');
  await expect(heading(shop, '과자 2가지')).toBeVisible();
  expect(await found(shop, '바삭 감자칩')).toHaveLength(0);
});

test('완전 삭제: 못 지우는 것을 그대로 둘 수 있고, 모두 기록이 있으면 판매 중지만 권한다', async ({ shop }) => {
  await orderByPhone(shop, '바삭 새우칩');
  await pick(shop, '바삭 새우칩', '포도 젤리');
  await button(shop, '완전 삭제').click();
  await dialog(shop).getByRole('checkbox').click();
  await dialog(shop).getByRole('button', { name: '1가지 완전 삭제' }).click();
  await expect(toast(shop)).toContainText('1가지 지움');
  await expect(heading(shop, '과자 4가지')).toBeVisible();

  await button(shop, '여러 개 고르기').click();
  await goods(shop, '바삭 새우칩').click();
  await button(shop, '완전 삭제').click();
  await expect(heading(shop, '바삭 새우칩은 완전히 지울 수 없어요')).toBeVisible();
  await dialog(shop).getByRole('button', { name: '판매 중지하기' }).click();
  await expect(toast(shop)).toContainText('바삭 새우칩 판매 중지함');
  await button(shop, '되돌리기').click();
  await expect(heading(shop, '과자 4가지')).toBeVisible();
});

test('지우려고 보는 사이에 다른 휴대폰이 발주하면 안 지우고, 창이 새로 바뀐다', async ({ shop }) => {
  await pick(shop, '바삭 새우칩');
  await button(shop, '완전 삭제').click();
  await expect(heading(shop, '바삭 새우칩 완전히 지울까요?')).toBeVisible();
  await orderByPhone(shop, '바삭 새우칩');
  await dialog(shop).getByRole('button', { name: '완전 삭제' }).click();
  await expectReadable(shop.getByText('그 사이에 목록이 바뀌었어요. 다시 골라 주세요.'));
  await expect(heading(shop, '바삭 새우칩은 완전히 지울 수 없어요')).toBeVisible();
  expect(await found(shop, '바삭 새우칩')).toHaveLength(1);
});

test('고르는 사이에 없어진 상품은 빼고 나머지만 옮긴다', async ({ shop }) => {
  await pick(shop, '바삭 새우칩', '포도 젤리');
  const [jelly] = await found(shop, '포도 젤리');
  await call(shop, 'POST', '/api/products/erase', { ids: [jelly!.id], stopRest: false });
  await button(shop, '옮기기').click();
  await dialog(shop).getByRole('button', { name: /^아이스크림/ }).click();
  await expect(toast(shop)).toContainText('1가지를 아이스크림으로 옮김');
});

test('작은 휴대폰에서도 버튼 글자가 안 잘리고, 완전 삭제 창의 버튼이 화면 안에 있다', async ({ shop }) => {
  await orderByPhone(shop, '바삭 새우칩');
  await shop.setViewportSize({ width: 320, height: 568 });
  await pick(shop);
  await button(shop, '전부 고르기').click();
  for (const name of ['옮기기', '판매 중지', '완전 삭제']) {
    expect(await shop.getByText(name, { exact: true }).evaluate((text) => text.scrollWidth <= text.clientWidth), name).toBe(true);
  }
  await button(shop, '완전 삭제').click();
  await expect(heading(shop, '4가지를 완전히 지울까요?')).toBeVisible();
  await expect(dialog(shop).getByRole('button', { name: '취소' })).toBeInViewport({ ratio: 1 });
  const rest = dialog(shop).getByRole('checkbox', { name: '이 1가지는 판매 중지할게요' });
  await rest.scrollIntoViewIfNeeded();
  await rest.click();
  const yes = dialog(shop).getByRole('button', { name: '4가지 완전 삭제' });
  await expect(yes).toBeInViewport({ ratio: 1 });
  await yes.click();
  await expect(toast(shop)).toContainText('4가지 지움');
});

test('다른 종류를 불러오는 동안에는 전부 고르기를 못 누른다. 앞 종류의 상품이 골라지면 안 된다', async ({ shop }) => {
  let answer = () => {};
  const asked = new Promise<void>((resolve) => (answer = resolve));
  await shop.route(/\/api\/products\?.*sub=/, async (route) => (await asked, await route.continue()));
  await pick(shop);
  await shop.getByRole('tab', { name: '초콜릿' }).click();
  await expect(button(shop, '전부 고르기')).toBeDisabled();
  answer();
  await button(shop, '전부 고르기').click();
  await expect(heading(shop, '1가지 고름')).toBeVisible();
});

test('찾은 것이 너무 많으면 앞의 50가지만 고른다고 알려준다', async ({ shop }) => {
  await Promise.all(Array.from({ length: 51 }, (_, i) => call(shop, 'POST', '/api/products', { name: `별사탕 ${i + 1}호` })));
  await pick(shop);
  await shop.getByRole('searchbox', { name: '상품 찾기' }).fill('별사탕');
  await expect(shop.getByTestId('goods').first()).toContainText('별사탕');
  await expect(shop.getByText('50가지 넘게 찾아서 앞의 50가지만 보여요')).toBeVisible();
  await button(shop, '전부 고르기').click();
  await expect(heading(shop, '50가지 고름')).toBeVisible();
});
