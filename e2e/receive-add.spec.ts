import type { Page } from '@playwright/test';
import { invoicePdf, invoicePhoto, smeared } from '../server/test/fixtures/invoice';
import { call, expect, openMenu, test } from './fixtures';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true }).filter({ visible: true });
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name }).filter({ visible: true });

// An invoice of long ago would be asked about.
const day = new Date(Date.now() - 3 * 86_400_000);
const date = `${day.getUTCMonth() + 1}/${day.getUTCDate()}/${day.getUTCFullYear()}`;
const pdf = (buffer = invoicePdf([{ date }])) => ({ name: 'invoice.pdf', mimeType: 'application/pdf', buffer });
const photo = (buffer: Buffer) => ({ name: 'page.jpg', mimeType: 'image/jpeg', buffer });
const good = invoicePhoto({ made: { date } });

async function choose(page: Page, name: string, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, name).click()]);
  await chooser.setFiles(files);
}

async function openCamera(page: Page) {
  await openMenu(page, '입고');
  await button(page, '사진 찍기').click();
}

/** Slow enough to see the page while it is read. */
const slowly = (page: Page) =>
  page.route(/\/api\/invoices\/[^/]+$/, async (route) => {
    await new Promise((done) => setTimeout(done, 700));
    await route.continue();
  });

test('PDF 올리기 → 읽는 중 → 확인 화면', async ({ home }) => {
  await openMenu(home, '입고');
  await expect(heading(home, 'invoice 넣기')).toBeVisible();
  await slowly(home);
  await choose(home, 'PDF 올리기', [pdf()]);
  await expect(heading(home, 'invoice를 읽고 있어요')).toBeVisible();
  await expect(heading(home, 'GANA TRADING INC.')).toBeVisible();
});

test('흐린 사진이면 흐린 곳을 보여주고 "다시 찍기"와 "이대로 쓰기"', async ({ home }) => {
  const blurry = photo(await smeared(await good));
  await openCamera(home);
  await choose(home, '사진 고르기', [blurry]);
  await expect(heading(home, '흐리게 찍혔어요')).toBeVisible();
  await expect(home.getByText('여기를 못 읽어요')).toBeVisible();
  await button(home, '다시 찍기').click();
  await expect(heading(home, '흐리게 찍혔어요')).toHaveCount(0);
  await expect(button(home, /다 찍음/)).toHaveCount(0);

  await choose(home, '사진 고르기', [blurry]);
  await button(home, '이대로 쓰기').click();
  await expect(button(home, '찍은 사진 1장')).toBeVisible();
  await expect(button(home, '다 찍음')).toBeEnabled();
});

test('사진이 통째로 흐리면 자리 없이 알려준다', async ({ home }) => {
  await openCamera(home);
  await choose(home, '사진 고르기', [photo(await invoicePhoto({ blur: 9 }))]);
  await expect(heading(home, '흐리게 찍혔어요')).toBeVisible();
  await expect(home.getByText('여기를 못 읽어요')).toHaveCount(0);
});

test('작은 화면에서도 사진을 고를 수 있다', async ({ home }) => {
  await home.setViewportSize({ width: 320, height: 568 });
  await openCamera(home);
  await choose(home, '사진 고르기', [photo(await good)]);
  await choose(home, '사진 고르기', [photo(await good)]);
  await expect(button(home, '찍은 사진 2장')).toBeVisible();
});

test('세 장을 이어 찍고 한 장을 지울 수 있다', async ({ home }) => {
  const page = photo(await good);
  await openCamera(home);
  await choose(home, '사진 고르기', [page]);
  await expect(button(home, '찍은 사진 1장')).toBeVisible();
  await choose(home, '사진 고르기', [page, page]);
  await button(home, '찍은 사진 3장').click();
  await button(home, '2번째 사진 지우기').click();
  await expect(button(home, /번째 사진 지우기/)).toHaveCount(2);
  await button(home, '닫기').last().click();
  await expect(button(home, '찍은 사진 2장')).toBeVisible();
  await slowly(home);
  await button(home, '다 찍음').click();
  await expect(heading(home, 'invoice를 읽고 있어요')).toBeVisible();
  await expect(home.getByText('2장 중 0장 읽음')).toBeVisible();
  expect(await call(home, 'GET', '/api/invoices')).toMatchObject([{ pages: 2 }]);
});

test('사진이 안 올라가면 지우거나 다시 보낼 수 있고, 찍은 것은 남아 있다', async ({ home }) => {
  await openCamera(home);
  await home.route('**/api/photos', (route) => route.fulfill({ status: 400, json: { code: 'bad_photo', message: '사진 파일이 아니에요.' } }));
  await choose(home, '사진 고르기', [photo(await good)]);
  await expect(home.getByRole('alert')).toContainText('사진 파일이 아니에요.');
  await expect(button(home, '찍은 사진 1장')).toBeVisible();
  await home.unroute('**/api/photos');
  await button(home, '다시 보내기').click();
  await expect(home.getByRole('alert')).toHaveCount(0);
  await expect(button(home, '다 찍음')).toBeEnabled();
});

test('읽는 중에 나갔다 와도 입고 메뉴에 "이어서 하기"가 있다', async ({ home }) => {
  await openMenu(home, '입고');
  await slowly(home);
  await choose(home, 'PDF 올리기', [pdf()]);
  await expect(heading(home, 'invoice를 읽고 있어요')).toBeVisible();
  await openMenu(home, '대시보드');
  await openMenu(home, '입고');
  await button(home, /^GANA TRADING INC\., .*이어서 하기$/).click();
  await expect(heading(home, 'GANA TRADING INC.')).toBeVisible();
});

test('비밀번호 걸린 PDF의 이유가 보인다', async ({ home }) => {
  await openMenu(home, '입고');
  await choose(home, 'PDF 올리기', [pdf(invoicePdf([{}], { locked: true }))]);
  await expect(home.getByRole('alert')).toContainText('PDF에 비밀번호가 걸려 있어요');
  await expect(heading(home, 'invoice 넣기')).toBeVisible();
});

test('못 읽은 invoice는 이유가 나오고, 다시 읽거나 지울 수 있다', async ({ home }) => {
  await openMenu(home, '입고');
  await choose(home, 'PDF 올리기', [pdf(invoicePdf([{ lines: [], charges: [] }]))]);
  await expect(heading(home, 'invoice를 못 읽었어요')).toBeVisible();
  await expect(home.getByText('상품 줄을 못 찾았어요.')).toBeVisible();
  await button(home, '다시 읽기').click();
  await expect(heading(home, 'invoice를 못 읽었어요')).toBeVisible();
  await button(home, 'invoice 지우기').click();
  await home.getByRole('dialog').getByRole('button', { name: '지우기' }).click();
  await expect(heading(home, 'invoice 넣기')).toBeVisible();
  await expect(button(home, /이어서 하기|못 읽었어요/)).toHaveCount(0);
});

test.describe('발주한 물건이 오면', () => {
  test.use({ more: 'order' });

  test('오는 중과 "받음"에서 invoice 넣기로 간다', async ({ home }) => {
    await button(home, '한꺼번에 발주').click();
    await button(home, '발주서 만들기').click();
    await button(home, '가나상사 이메일 확인하기').click();
    await button(home, '이메일 보내기').click();
    await openMenu(home, '대시보드');
    await home.getByRole('tab', { name: /^오는 중/ }).click();
    await button(home, 'invoice 넣기').click();
    await expect(heading(home, 'invoice 넣기')).toBeVisible();
    await button(home, '뒤로').click();
    await button(home, /받음$/).click();
    await button(home, 'invoice가 있어요').click();
    await expect(heading(home, 'invoice 넣기')).toBeVisible();
  });
});
