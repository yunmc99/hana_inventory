import type { Category } from '@hana/core';
import type { Page } from '@playwright/test';
import { call, expect, expectReadable, openMenu, test } from './fixtures';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const dialog = (page: Page) => page.getByRole('dialog');
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const box = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });

const kinds = (page: Page) => page.getByText('세부 종류', { exact: true }).locator('..');

/** From the shelves to the page where one category is edited. */
async function edit(page: Page, category: RegExp) {
  await button(page, '고치기').click();
  await expect(heading(page, '카테고리 정리')).toBeVisible();
  await button(page, category).last().click();
  await expect(heading(page, '카테고리 고치기')).toBeVisible();
}

test('첫 재고 화면의 고치기에서 카테고리 이름, 그림, 종류를 한 번에 고치고 되돌린다', async ({ shop }) => {
  await edit(shop, /^과자 5가지$/);
  await box(shop, '이름').fill('과자와 간식');
  await button(shop, '그림 바꾸기').click();
  await dialog(shop).getByRole('radio', { name: '봉지', exact: true }).click();
  await expect(dialog(shop)).toHaveCount(0);
  await expect(kinds(shop)).toContainText('4가지');
  await expect(box(shop, '스낵 이름').locator('..')).toContainText('2가지');
  await box(shop, '쿠키와 빵 이름').fill('쿠키');
  await button(shop, '사탕과 젤리 빼기').click();
  await expect(shop.getByText('사탕과 젤리 뺌. 상품 1가지는 전체에 남아요')).toBeVisible();
  await button(shop, '스낵 빼기').click();
  await button(shop, '스낵 되돌리기').click();
  await button(shop, '종류 추가').click();
  await box(shop, '새 종류 이름').fill('쌀과자');
  await button(shop, '저장').click();
  await expect(shop.getByRole('status')).toContainText('저장함');

  await expect(button(shop, '과자와 간식 5가지')).toBeVisible();
  await button(shop, '재고로').click();
  await button(shop, /^과자와 간식 5가지/).click();
  await expect(shop.getByRole('tab')).toHaveText(['전체', '스낵', '초콜릿', '쿠키', '쌀과자']);
  await shop.getByRole('tab', { name: '쿠키' }).click();
  await expect(shop.getByTestId('goods')).toHaveText([/초코 파이/]);

  await button(shop, '되돌리기').click();
  await expect(shop.getByRole('status')).toHaveText('되돌림');
  await expect(heading(shop, '과자 5가지')).toBeVisible();
  await expect(shop.getByRole('tab')).toHaveText(['전체', '스낵', '초콜릿', '쿠키와 빵', '사탕과 젤리']);
});

test('카테고리 안에는 고치기가 없다', async ({ shop }) => {
  await expect(button(shop, '고치기')).toBeVisible();
  await button(shop, /^과자/).click();
  await expect(heading(shop, '과자 5가지')).toBeVisible();
  await expect(button(shop, '고치기')).toHaveCount(0);
});

test('상품이 있는 카테고리를 지우면 어디로 옮길지 묻고, 되돌리면 상품까지 돌아온다', async ({ shop }) => {
  await edit(shop, /^과자 5가지$/);
  await button(shop, '카테고리 지우기').click();
  await expect(heading(shop, '상품 5가지를 어디로 옮길까요?')).toBeVisible();
  await expect(dialog(shop)).toContainText('옮긴 다음 과자 카테고리를 지워요');
  await expect(dialog(shop).getByRole('button', { name: /^과자/ })).toHaveCount(0);
  await dialog(shop).getByRole('button', { name: '음료 1가지' }).click();
  await dialog(shop).getByRole('button', { name: '전체 카테고리' }).click();
  await dialog(shop).getByRole('button', { name: '음료 1가지' }).click();
  await dialog(shop).getByRole('button', { name: '정하지 않음' }).click();
  await expect(shop.getByRole('status')).toContainText('과자 지움, 5가지를 음료로 옮김');
  await expect(button(shop, '음료 6가지')).toBeVisible();
  await expect(button(shop, /^과자/)).toHaveCount(0);
  await button(shop, '되돌리기').click();
  await expect(button(shop, '과자 5가지')).toBeVisible();
  await expect(button(shop, '음료 1가지')).toBeVisible();
});

test('빈 카테고리는 바로 지우고, 되돌리면 제자리에 돌아온다', async ({ shop }) => {
  await edit(shop, /^김치와 반찬 비어 있음$/);
  await button(shop, '카테고리 지우기').click();
  await expect(shop.getByRole('status')).toContainText('김치와 반찬 지움');
  await expect(button(shop, /^김치와 반찬/)).toHaveCount(0);
  await button(shop, '되돌리기').click();
  await expect(button(shop, '김치와 반찬 비어 있음')).toBeVisible();
});

test('빈 이름, 이미 있는 이름, 같은 종류 두 개는 이유를 말하고 막는다', async ({ shop }) => {
  await edit(shop, /^과자 5가지$/);
  const refused = async (why: string) => {
    await button(shop, '저장').click();
    await expect(shop.getByRole('alert')).toHaveText(why);
  };
  await box(shop, '이름').fill(' ');
  await refused('이름을 넣어 주세요');
  await box(shop, '이름').fill('음 료');
  await refused('이미 있는 카테고리예요');
  await box(shop, '이름').fill('과자');
  await expect(shop.getByRole('alert')).toHaveCount(0);
  await box(shop, '스낵 이름').fill('초콜릿');
  await refused('같은 종류가 두 개 있어요');
  await box(shop, '스낵 이름').fill('');
  await refused('종류 이름을 넣어 주세요');
});

test('고치다 나가면 버렸다고 알리고, 되돌리면 적던 것이 남아 있다', async ({ shop }) => {
  await edit(shop, /^과자 5가지$/);
  await box(shop, '이름').fill('주전부리');
  await button(shop, '취소').click();
  await expect(shop.getByRole('status')).toContainText('고친 내용 버림');
  await button(shop, '되돌리기').click();
  await expect(box(shop, '이름')).toHaveValue('주전부리');
});

/** Another phone adds a finer kind to the drinks. */
async function addElsewhere(page: Page, name: string) {
  const { id, subs } = (await call<Category[]>(page, 'GET', '/api/categories')).find((c) => c.name === '음료')!;
  await call(page, 'PATCH', `/api/categories/${id}`, { seen: subs, subs: [...subs.map((was) => ({ was, name: was })), { name }] });
}

test('다른 휴대폰이 먼저 종류를 고쳤으면, 여기서 고친 종류는 저장하지 않고 알려준다', async ({ shop }) => {
  await edit(shop, /^음료 1가지$/);
  await addElsewhere(shop, '술');
  await box(shop, '커피와 차 이름').fill('커피');
  await button(shop, '저장').click();
  await expectReadable(shop.getByText('그 사이에 바뀌었어요. 다시 열어 주세요.'));
});

test('이름만 고치면 다른 휴대폰이 넣은 종류는 그대로 있고, 아무것도 안 고치면 그냥 나간다', async ({ shop }) => {
  await edit(shop, /^음료 1가지$/);
  await addElsewhere(shop, '술');
  await box(shop, '이름').fill('마실 것');
  await button(shop, '저장').click();
  await expect(shop.getByRole('status')).toContainText('저장함');
  await button(shop, /^마실 것 1가지$/).click();
  await expect(box(shop, '술 이름')).toBeVisible();
  await button(shop, '저장').click();
  await expect(heading(shop, '카테고리 정리')).toBeVisible();
});

test('카테고리 정리에서 새 카테고리를 만들고, 설정에서도 같은 화면으로 온다', async ({ shop }) => {
  await button(shop, '고치기').click();
  // The page before has a button of that name too.
  await expect(heading(shop, '카테고리 정리')).toBeVisible();
  await button(shop, '카테고리 추가').click();
  await shop.getByLabel('카테고리 이름').fill('건강식품');
  await button(shop, '추가하기').click();
  await expect(button(shop, '건강식품 비어 있음')).toBeVisible();
  await openMenu(shop, '설정');
  await button(shop, /^카테고리 정리, 15개/).click();
  await button(shop, '건강식품 비어 있음').click();
  await expect(kinds(shop)).toContainText('0가지');
  await button(shop, '뒤로').click();
  await expect(heading(shop, '카테고리 정리')).toBeVisible();
  await button(shop, '설정으로').click();
  await expect(heading(shop, '설정')).toBeVisible();
});
