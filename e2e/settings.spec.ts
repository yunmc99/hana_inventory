import type { Page } from '@playwright/test';
import { expect, openSettings, signIn, STORE, test } from './fixtures';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const dialog = (page: Page) => page.getByRole('dialog');

test('매장과 발주 이메일: 빈 이름과 틀린 주소를 막고, 저장한 뒤 되돌릴 수 있다', async ({ shop }) => {
  await openSettings(shop, '매장과 발주 이메일, 하나마트');
  await expect(shop.getByText('거래처 답장이 이 주소로 와요. 로그인할 때도 써요.')).toBeVisible();
  await shop.getByLabel('매장 이름').fill(' ');
  await button(shop, '저장').click();
  await expect(shop.getByRole('alert')).toHaveText('매장 이름을 적어 주세요.');
  await shop.getByLabel('매장 이름').fill('하나마트 본점');
  await shop.getByLabel('매장 이메일').fill('shop@store');
  await button(shop, '저장').click();
  await expect(shop.getByRole('alert')).toHaveText('이메일 주소를 다시 봐 주세요.');
  await shop.getByLabel('매장 이메일').fill(STORE.email);
  await shop.getByLabel('발주 이메일 끝인사').fill('감사합니다.');
  await button(shop, '저장').click();
  await expect(shop.getByRole('status')).toContainText('저장함');
  await button(shop, '매장과 발주 이메일, 하나마트 본점').click();
  await expect(shop.getByLabel('발주 이메일 끝인사')).toHaveValue('감사합니다.');
  await button(shop, '설정으로').click();
  await button(shop, '되돌리기').click();
  await expect(button(shop, '매장과 발주 이메일, 하나마트')).toBeVisible();
});

test('로그인 이메일을 바꿀 때만 지금 비밀번호를 묻고, 되돌리기도 된다', async ({ shop }) => {
  await openSettings(shop, '매장과 발주 이메일');
  const password = shop.getByLabel('지금 비밀번호');
  await expect(shop.getByLabel('매장 이메일')).toHaveValue(STORE.email);
  await expect(password).toHaveCount(0);
  await shop.getByLabel('매장 이메일').fill('owner@store.example');
  await expect(shop.getByText('로그인 이메일도 바뀌어서 지금 비밀번호가 필요해요.')).toBeVisible();
  await button(shop, '저장').click();
  await expect(shop.getByRole('alert')).toHaveText('로그인 이메일을 바꾸려면 지금 비밀번호를 적어 주세요.');
  await password.fill('mart-0000');
  await button(shop, '저장').click();
  await expect(shop.getByRole('alert')).toHaveText('지금 비밀번호가 달라요.');
  await password.fill(STORE.password);
  await button(shop, '저장').click();
  await expect(shop.getByRole('status')).toContainText('저장함');
  await button(shop, '되돌리기').click();
  await expect(shop.getByRole('status')).toHaveText('되돌림');
  await button(shop, '매장과 발주 이메일, 하나마트').click();
  await expect(shop.getByLabel('매장 이메일')).toHaveValue(STORE.email);
});

test('매장 정보를 고치다 나가면 버렸다고 알리고, 되돌리면 적던 글이 남아 있다', async ({ shop }) => {
  await openSettings(shop, '매장과 발주 이메일');
  await shop.getByLabel('발주 이메일 첫인사').fill('안녕하세요.');
  await button(shop, '설정으로').click();
  await expect(shop.getByRole('status')).toContainText('고친 내용 버림');
  await button(shop, '되돌리기').click();
  await expect(shop.getByLabel('발주 이메일 첫인사')).toHaveValue('안녕하세요.');
});

test('카테고리 정리: 이름을 고치고, 상품이 있으면 못 지우고, 빈 것은 지웠다가 되돌린다', async ({ shop }) => {
  await openSettings(shop, '카테고리 정리, 14개');
  await button(shop, '과자 5가지').click();
  await expect(dialog(shop)).toContainText('상품 5가지를 다른 카테고리로 옮기면 지울 수 있어요.');
  await expect(button(shop, '카테고리 지우기')).toHaveCount(0);
  await shop.getByLabel('카테고리 이름').fill('음료');
  await dialog(shop).getByRole('button', { name: '저장' }).click();
  await expect(dialog(shop).getByRole('alert')).toHaveText('이미 있는 카테고리예요');
  await shop.getByLabel('카테고리 이름').fill('과자와 간식');
  await dialog(shop).getByRole('button', { name: '저장' }).click();
  await expect(shop.getByRole('status')).toContainText('저장함');
  await expect(button(shop, '과자와 간식 5가지')).toBeVisible();

  await button(shop, '김치와 반찬 비어 있음').click();
  await button(shop, '카테고리 지우기').click();
  await expect(shop.getByRole('status')).toContainText('김치와 반찬 지움');
  await expect(button(shop, /^김치와 반찬/)).toHaveCount(0);
  await button(shop, '되돌리기').click();
  await expect(button(shop, '김치와 반찬 비어 있음')).toBeVisible();
});

test('판매 중지한 상품을 다시 팔기 → 재고 목록에 나온다', async ({ shop }) => {
  await button(shop, /^음료/).click();
  await button(shop, /^배 주스/).click();
  await button(shop, '자세히').click();
  await button(shop, '고치기').click();
  await button(shop, '판매 중지').click();
  await dialog(shop).getByRole('button', { name: '판매 중지' }).click();
  await openSettings(shop, '판매 중지한 상품, 1가지');
  await expect(shop.getByText('238ml, 오늘 중지')).toBeVisible();
  await button(shop, '배 주스 다시 팔기').click();
  await expect(shop.getByText('판매 중지한 상품이 없어요.')).toBeVisible();
  await expect(shop.getByRole('status')).toContainText('배 주스 다시 팔아요');
  await button(shop, '메뉴 열기').click();
  await shop.getByRole('link', { name: '재고' }).click();
  await button(shop, /^음료/).click();
  await expect(button(shop, '배 주스 238ml 1,240개')).toBeVisible();
});

test('비밀번호를 바꾸면 다른 브라우저는 로그인 화면으로 간다', async ({ shop, browser, baseURL }) => {
  const other = await (await browser.newContext({ baseURL })).newPage();
  await signIn(other);
  await expect(other.getByRole('heading', { name: /^재고 / })).toBeVisible();

  await openSettings(shop, '비밀번호 바꾸기');
  const change = async (now: string, next: string, again: string) => {
    await shop.getByLabel('지금 비밀번호').fill(now);
    await shop.getByLabel('새 비밀번호', { exact: true }).fill(next);
    await shop.getByLabel('새 비밀번호 한 번 더').fill(again);
    await button(shop, '바꾸기').click();
  };
  const alert = shop.getByRole('alert');
  await change('', 'new-mart-1', 'new-mart-1');
  await expect(alert).toHaveText('지금 비밀번호를 적어 주세요.');
  await change(STORE.password, 'short', 'short');
  await expect(alert).toHaveText('새 비밀번호는 8자 이상이어야 해요.');
  await change(STORE.password, 'new-mart-1', 'new-mart-2');
  await expect(alert).toHaveText('새 비밀번호 두 개가 서로 달라요.');
  await change('mart-0000', 'new-mart-1', 'new-mart-1');
  await expect(alert).toHaveText('지금 비밀번호가 달라요.');
  await change(STORE.password, 'new-mart-1', 'new-mart-1');
  await expect(shop.getByRole('status')).toContainText('비밀번호 바꿈');
  await expect(shop.getByRole('heading', { name: '설정', exact: true })).toBeVisible();

  await button(other, /^과자/).click();
  await expect(button(other, '로그인')).toBeVisible();
  await signIn(other, 'new-mart-1');
  await expect(other.getByRole('heading', { name: /^재고 / })).toBeVisible();
  await other.context().close();
});

test('로그아웃은 한 번 묻고, 이 휴대폰만 나간다', async ({ shop, request }) => {
  const token = await shop.evaluate(() => localStorage.getItem('token'));
  await openSettings(shop, '로그아웃');
  await expect(dialog(shop)).toContainText('이 휴대폰에서만 나가요. 재고와 발주는 그대로 있어요.');
  await dialog(shop).getByRole('button', { name: '로그아웃' }).click();
  await expect(button(shop, '로그인')).toBeVisible();
  const old = await request.get('/api/categories', { headers: { authorization: `Bearer ${token}` } });
  expect(old.status()).toBe(401);
});
