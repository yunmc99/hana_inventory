import type { Page } from '@playwright/test';
import { expect, expectReadable, found, look, loseAnswers, setStock, test } from './fixtures';

const open = (page: Page, category: string) => page.getByRole('button', { name: new RegExp(`^${category}`) }).click();
const goods = (page: Page) => page.getByTestId('goods');
const sheet = (page: Page) => page.getByRole('dialog');
const panel = (page: Page) => page.getByRole('dialog', { name: '개수 고치기' });

test('첫 화면은 카테고리마다 가짓수와 부족한 수를 보여준다', async ({ shop }) => {
  await expect(shop.getByRole('heading', { name: '재고 8가지' })).toBeVisible();
  await expect(shop.getByRole('button', { name: /^과자/ })).toContainText('5가지 부족 2');
  await expect(shop.getByRole('button', { name: /^음료/ })).toContainText('1가지');
  await expect(shop.getByRole('button', { name: /^음료/ })).not.toContainText('부족');
});

test('카테고리 → 상품 → 개수 1,240으로 저장 → 목록에 1,240, 토스트의 되돌리기로 원래 숫자', async ({ shop }) => {
  await open(shop, '과자');
  await expect(shop.getByRole('heading', { name: '과자 5가지' })).toBeVisible();
  await shop.getByRole('button', { name: '바삭 새우칩 75g 3개' }).click();
  await expect(sheet(shop)).toContainText('지난번 산 곳');
  await expect(sheet(shop)).toContainText('가나상사');
  await shop.getByLabel('지금 개수').fill('1,240');
  await expect(sheet(shop)).toContainText('62박스, 1박스에 20개');
  await shop.getByRole('button', { name: '개수 저장' }).click();
  await expect(sheet(shop)).toHaveCount(0);
  await expect(shop.getByRole('button', { name: '바삭 새우칩 75g 1,240개' })).toBeVisible();
  await expect(shop.getByRole('status')).toContainText('바삭 새우칩 1,240개로 고침');
  await shop.getByRole('button', { name: '되돌리기' }).click();
  await expect(shop.getByRole('button', { name: '바삭 새우칩 75g 3개' })).toBeVisible();
});

test('개수 칸이 비었거나 숫자가 아니면 저장이 꺼진다', async ({ shop }) => {
  await open(shop, '과자');
  await shop.getByRole('button', { name: /^바삭 새우칩/ }).click();
  const save = shop.getByRole('button', { name: '개수 저장' });
  await expect(save).toBeEnabled();
  await shop.getByLabel('지금 개수').fill('');
  await expect(save).toBeDisabled();
  await shop.getByLabel('지금 개수').fill('12.5');
  await expect(save).toBeDisabled();
  await expect(sheet(shop)).toContainText('개수는 숫자로만 넣어 주세요');
});

test('적은 순, 많은 순, 이름순으로 바꾸고 세부 종류로 나눈다', async ({ shop }) => {
  await open(shop, '과자');
  const names = () => goods(shop).evaluateAll((all) => all.map((x) => x.getAttribute('aria-label')));
  await expect.poll(names).toEqual(['초코 막대과자 47g 없음', '바삭 새우칩 75g 3개', '초코 파이 12개입 24개', '바삭 감자칩 60g 64개', '포도 젤리 50g 재고 미확인']);
  await shop.getByRole('button', { name: /^순서 바꾸기/ }).click();
  await expect.poll(async () => (await names())[0]).toBe('바삭 감자칩 60g 64개');
  await shop.getByRole('button', { name: /^순서 바꾸기/ }).click();
  await expect.poll(async () => (await names())[1]).toBe('바삭 새우칩 75g 3개');
  await shop.getByRole('tab', { name: '초콜릿' }).click();
  await expect.poll(names).toEqual(['초코 막대과자 47g 없음']);
});

test('검색: 이름을 치면 카테고리 대신 결과가 나오고, 지우면 돌아온다. 없으면 "찾는 상품이 없어요."', async ({ shop }) => {
  const box = shop.getByLabel('상품 찾기');
  await box.fill('얼큰');
  await expect(shop.getByRole('heading', { name: '2가지 찾음' })).toBeVisible();
  await expect(shop.getByRole('button', { name: '얼큰 라면 120g 84개' })).toBeVisible();
  await expect(shop.getByRole('button', { name: /^과자/ })).toHaveCount(0);
  await box.fill('없는이름');
  await expect(shop.getByText('찾는 상품이 없어요.')).toBeVisible();
  await shop.getByRole('button', { name: '지우기' }).click();
  await expect(shop.getByRole('button', { name: /^과자/ })).toBeVisible();
});

test('검색 결과에서 고친 개수도 바로 보인다', async ({ shop }) => {
  await shop.getByLabel('상품 찾기').fill('배 주스');
  await shop.getByRole('button', { name: '배 주스 238ml 1,240개' }).click();
  await shop.getByRole('button', { name: '1박스 빼기' }).click();
  await shop.getByRole('button', { name: '개수 저장' }).click();
  await expect(shop.getByRole('button', { name: '배 주스 238ml 1,168개' })).toBeVisible();
});

test('카테고리 추가: 같은 이름은 막고, 추가하면 맨 끝에 나온다', async ({ shop }) => {
  await shop.getByRole('button', { name: '카테고리 추가' }).click();
  await shop.getByRole('button', { name: '추가하기' }).click();
  await expect(sheet(shop).getByRole('alert')).toHaveText('이름을 넣어 주세요');
  await shop.getByLabel('카테고리 이름').fill('라면과국수');
  await shop.getByRole('button', { name: '추가하기' }).click();
  await expect(sheet(shop).getByRole('alert')).toHaveText('이미 있는 카테고리예요');
  await shop.getByLabel('카테고리 이름').fill('건강식품');
  await shop.getByRole('radio').nth(2).click();
  await shop.getByRole('button', { name: '추가하기' }).click();
  await expect(shop.getByRole('status')).toContainText('건강식품 추가함');
  const bays = shop.getByTestId('bay');
  await expect(bays.nth(-2)).toContainText('건강식품');
  await expect(bays.last()).toContainText('카테고리 추가');
  await open(shop, '건강식품');
  await expect(shop.getByText('아직 상품이 없어요')).toBeVisible();
});

test('카테고리 안에서 뒤로 가면 전체 카테고리로 돌아온다', async ({ shop }) => {
  await open(shop, '음료');
  await shop.getByRole('button', { name: '전체 카테고리로' }).click();
  await expect(shop.getByRole('heading', { name: '재고 8가지' })).toBeVisible();
});

test('인터넷이 끊기면 저장이 꺼지고 띠가 나온다. 다시 연결되면 저장된다', async ({ shop, context }) => {
  await open(shop, '과자');
  await shop.getByRole('button', { name: /^바삭 새우칩/ }).click();
  await context.setOffline(true);
  await expect(sheet(shop).getByRole('status')).toHaveText('인터넷이 끊겼어요. 연결되면 다시 바꿀 수 있어요.');
  await expect(shop.getByRole('button', { name: '개수 저장' })).toBeDisabled();
  await context.setOffline(false);
  await shop.getByRole('button', { name: '1개 더하기' }).click();
  await shop.getByRole('button', { name: '개수 저장' }).click();
  await expect(shop.getByRole('button', { name: '바삭 새우칩 75g 4개' })).toBeVisible();
});

test('두 휴대폰이 같은 상품에 하나씩 더하면 둘 다 남는다', async ({ shop, browser, baseURL }) => {
  const other = await (await browser.newContext({ baseURL, storageState: await shop.context().storageState() })).newPage();
  await other.goto('/stock');
  for (const page of [shop, other]) {
    await open(page, '과자');
    await page.getByRole('button', { name: /^바삭 새우칩/ }).click();
    await page.getByRole('button', { name: '1개 더하기' }).click();
  }
  await shop.getByRole('button', { name: '개수 저장' }).click();
  await expect(shop.getByRole('button', { name: '바삭 새우칩 75g 4개' })).toBeVisible();
  await other.getByRole('button', { name: '개수 저장' }).click();
  await expect(other.getByRole('button', { name: '바삭 새우칩 75g 5개' })).toBeVisible();
  await other.context().close();
});

const saved = (page: Page, name: string, size: string, n: string) => expect(page.getByRole('button', { name: `${name} ${size} ${n}개` })).toBeVisible();

test('답을 못 받은 저장 뒤에 같은 숫자를 다시 저장하면 정말로 저장된다', async ({ shop, browser, baseURL }) => {
  const other = await (await browser.newContext({ baseURL, storageState: await shop.context().storageState() })).newPage();
  const count = async (page: Page, now: string, n: string) => {
    await page.getByRole('button', { name: /^바삭 새우칩/ }).click();
    // Filling in what the box shows already is no typing for the browser, so the fresh number has to be there first.
    await expect(panel(page)).toContainText(`저장된 개수${now}개`);
    await page.getByLabel('지금 개수').fill(n);
    await page.getByRole('button', { name: '개수 저장' }).click();
  };
  await open(shop, '과자');
  const listen = await loseAnswers(shop, '**/api/products/*/stock');
  await count(shop, '3', '40');
  await expectReadable(shop.getByText('됐는지 확인 못 했어요. 다시 연결되면 봐 주세요.'));
  await expect(panel(shop)).toContainText('인터넷이 끊겼어요');
  // As soon as the server answers, the phone shows what the server has. The save did arrive.
  await expect(panel(shop)).toContainText('저장된 개수40개');
  await listen();
  await shop.getByRole('button', { name: '닫기' }).click({ position: { x: 20, y: 20 } });

  await other.goto('/stock');
  await open(other, '과자');
  await count(other, '40', '55');
  await saved(other, '바삭 새우칩', '75g', '55');
  await look(shop);
  await saved(shop, '바삭 새우칩', '75g', '55');
  await count(shop, '55', '40');
  await expect(sheet(shop)).toHaveCount(0);
  await saved(shop, '바삭 새우칩', '75g', '40');
  expect((await found(shop, '바삭 새우칩')).map((p) => p.stock)).toEqual([40]);
  await other.context().close();
});

test('개수 칸을 누른 뒤에 새 숫자가 와도, 치는 숫자가 그 뒤에 붙지 않는다', async ({ shop }) => {
  await open(shop, '과자');
  await shop.getByRole('button', { name: /^바삭 새우칩/ }).click();
  const box = shop.getByLabel('지금 개수');
  await box.click();
  await setStock(shop, '바삭 새우칩', 55);
  await look(shop);
  await expect(box).toHaveValue('55');
  await shop.keyboard.type('40');
  await expect(box).toHaveValue('40');
});

test('개수를 저장하지 못하면 열려 있는 창 위에 이유가 보인다', async ({ shop }) => {
  await open(shop, '과자');
  await shop.route('**/api/products/*/stock', (route) => route.fulfill({ status: 409, json: { code: 'merged', message: '다른 상품과 묶였어요. 다시 열어 주세요.' } }));
  await shop.getByRole('button', { name: /^바삭 새우칩/ }).click();
  await shop.getByRole('button', { name: '1개 더하기' }).click();
  await shop.getByRole('button', { name: '개수 저장' }).click();
  await expectReadable(shop.getByText('다른 상품과 묶였어요. 다시 열어 주세요.'));
  await expect(shop.getByLabel('지금 개수')).toHaveValue('4');
});

test('와이파이는 되는데 서버가 답이 없으면 띠가 나오고, 다시 답하면 숫자부터 새로 읽는다', async ({ shop, browser, baseURL }) => {
  const other = await (await browser.newContext({ baseURL, storageState: await shop.context().storageState() })).newPage();
  await open(shop, '과자');
  await saved(shop, '바삭 새우칩', '75g', '3');
  const all = /\/(api|health)/;
  await shop.route(all, (route) => route.abort());
  await look(shop);
  await expect(shop.getByRole('status')).toHaveText('인터넷이 끊겼어요. 연결되면 다시 바꿀 수 있어요.');
  await saved(shop, '바삭 새우칩', '75g', '3');

  await other.goto('/stock');
  await open(other, '과자');
  await other.getByRole('button', { name: /^바삭 새우칩/ }).click();
  await other.getByRole('button', { name: '1개 더하기' }).click();
  await other.getByRole('button', { name: '개수 저장' }).click();
  await saved(other, '바삭 새우칩', '75g', '4');
  await shop.unroute(all);
  await expect(shop.getByRole('status')).toHaveCount(0);
  await saved(shop, '바삭 새우칩', '75g', '4');
  await other.context().close();
});

test('다른 휴대폰이 재고 미확인으로 만든 상품에 더하면 저장했다고 하지 않는다', async ({ shop }) => {
  await open(shop, '과자');
  await shop.route('**/api/products/*/stock', (route) => route.fulfill({ json: { after: null, movementId: null } }));
  await shop.getByRole('button', { name: /^바삭 새우칩/ }).click();
  await shop.getByRole('button', { name: '1개 더하기' }).click();
  await shop.getByRole('button', { name: '개수 저장' }).click();
  await expect(shop.getByRole('status')).toHaveText('바삭 새우칩 재고 미확인이에요. 세어서 넣어 주세요');
});
