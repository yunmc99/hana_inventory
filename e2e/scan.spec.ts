import type { Page } from '@playwright/test';
import { expect, expectReadable, found, loseAnswers, orderByPhone, test } from './fixtures';

const textbox = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });

/** A browser test has no camera, so it types the number under the bars. */
async function scan(page: Page, code: string) {
  await button(page, '번호 직접 입력').click();
  await textbox(page, '바코드 번호').fill(code);
  await button(page, '찾기').click();
}
async function openScan(page: Page, code: string) {
  await button(page, '스캔').click();
  await scan(page, code);
}
const NEW = '8800000000916';

test('묶인 바코드 둘을 각각 넣어도 같은 상품이 처음 등록한 이름으로 뜬다', async ({ shop }) => {
  await openScan(shop, '8800000000213');
  await expect(shop.getByRole('heading', { name: '얼큰 라면' })).toBeVisible();
  await expect(shop.getByText('바코드 2개 묶임')).toBeVisible();
  await expect(textbox(shop, '지금 개수')).toHaveValue('84');
  await button(shop, '다음 스캔').click();
  await scan(shop, '036000291452');
  await expect(shop.getByRole('heading', { name: '얼큰 라면' })).toBeVisible();
});

test('상품 화면에서 개수를 고치면 저장 단추가 나오고, 산 기록은 최근 것이 위다', async ({ shop }) => {
  await openScan(shop, '8800000000213');
  await expect(shop.getByTestId('bought')).toHaveCount(2);
  await expect(shop.getByTestId('bought').first()).toContainText('가나상사');
  await expect(shop.getByTestId('bought').first()).toContainText('개당 $0.85');
  await expect(button(shop, '개수 저장')).toHaveCount(0);
  await button(shop, '1박스 빼기').click();
  await button(shop, '개수 저장').click();
  await expect(shop.getByRole('status')).toContainText('얼큰 라면 44개로 고침');
  await expect(button(shop, '다음 스캔')).toBeVisible();
  await expect(textbox(shop, '지금 개수')).toHaveValue('44');
});

test('모르는 바코드 → 새 상품으로 등록 → 이름만 넣고 저장 → 상품 화면에 넣은 개수', async ({ shop }) => {
  await openScan(shop, NEW);
  await expect(shop.getByRole('heading', { name: '처음 보는 바코드예요' })).toBeVisible();
  await expect(shop.getByText(NEW)).toBeVisible();
  await button(shop, '새 상품으로 등록').click();
  await button(shop, '등록하기').click();
  await expect(shop.getByRole('alert')).toHaveText('이름을 넣어 주세요');
  await textbox(shop, '이름').fill('순한 사발면');
  await expect(button(shop, '카테고리, 라면과 국수, 컵라면')).toBeVisible();
  await textbox(shop, '지금 개수').fill('12');
  await button(shop, '등록하고 12개 넣기').click();
  await expect(shop.getByRole('heading', { name: '순한 사발면' })).toBeVisible();
  await expect(textbox(shop, '지금 개수')).toHaveValue('12');
  await button(shop, '다음 스캔').click();
  await scan(shop, NEW);
  await expect(shop.getByRole('heading', { name: '순한 사발면' })).toBeVisible();
});

test('새 상품에서 만든 카테고리는 그 상품에 바로 들어간다', async ({ shop }) => {
  await openScan(shop, NEW);
  await button(shop, '새 상품으로 등록').click();
  await textbox(shop, '이름').fill('홍삼 스틱');
  await button(shop, /^카테고리/).click();
  await button(shop, '새 카테고리 만들기').click();
  await textbox(shop, '카테고리 이름').fill('건강식품');
  await button(shop, '추가하기').click();
  await expect(button(shop, '카테고리, 건강식품')).toBeVisible();
  await button(shop, '등록하기').click();
  await expect(shop.getByRole('heading', { name: '홍삼 스틱' })).toBeVisible();
  await expect(textbox(shop, '지금 개수')).toHaveValue('');
});

test('모르는 바코드 → 있는 상품에 묶기 → 비슷한 이름이 먼저 → 확인 → 다시 찍으면 그 상품', async ({ shop }) => {
  await openScan(shop, NEW);
  await button(shop, '새 상품으로 등록').click();
  await textbox(shop, '이름').fill('얼큰라면');
  await button(shop, '비슷한 상품이 있어요').click();
  await expect(shop.getByRole('heading', { name: '어느 상품에 묶을까요?' })).toBeVisible();
  await expect(shop.getByText('이름이 비슷한 상품')).toBeVisible();
  await expect(shop.getByTestId('goods').and(shop.locator(':visible')).first()).toContainText('얼큰 라면');
  await button(shop, '얼큰 라면 120g 84개').click();
  await expect(shop.getByRole('dialog')).toContainText('앞으로 이 바코드를 찍어도 얼큰 라면으로 나오고, 재고도 하나로 합쳐요.');
  await button(shop, '묶기').click();
  await expect(shop.getByText('바코드 3개 묶임')).toBeVisible();
  await button(shop, '다음 스캔').click();
  await scan(shop, NEW);
  await expect(shop.getByRole('heading', { name: '얼큰 라면' })).toBeVisible();
});

test('있는 상품에 묶기에서 검색으로도 찾는다', async ({ shop }) => {
  await openScan(shop, NEW);
  await button(shop, '있는 상품에 묶기').click();
  await shop.getByRole('searchbox', { name: '상품 찾기' }).fill('배 주스');
  await button(shop, '배 주스 238ml 1,240개').click();
  await button(shop, '묶기').click();
  await expect(shop.getByText('바코드 2개 묶임')).toBeVisible();
});

test('박스 바코드면 "낱개 상품이 이거예요?"로 하나를 권한다', async ({ shop }) => {
  await openScan(shop, '18800000000111'); // the case of 8800000000114
  await expect(shop.getByText('낱개 상품이 이거예요?')).toBeVisible();
  await button(shop, '바삭 새우칩 75g에 묶기').click();
  await button(shop, '묶기').click();
  await expect(shop.getByRole('heading', { name: '바삭 새우칩' })).toBeVisible();
});

test('새 상품에 사진을 넣으면 목록과 상품 화면에 그림 대신 사진이 나온다', async ({ shop }) => {
  await openScan(shop, NEW);
  await button(shop, '새 상품으로 등록').click();
  await textbox(shop, '이름').fill('사진 과자');
  await button(shop, '사진 넣기').click();
  const chooser = shop.waitForEvent('filechooser');
  await button(shop, '앨범에서 고르기').click();
  await (await chooser).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(shop.getByRole('img', { name: '상품 사진' })).toBeVisible();
  await button(shop, '등록하기').click();
  await expect(shop.getByRole('heading', { name: '사진 과자' })).toBeVisible();
  await expect(shop.getByRole('img', { name: '상품 사진' })).toBeVisible();
  await button(shop, '카메라로').click();
  await button(shop, '메뉴 열기').click();
  await shop.getByRole('link', { name: '재고' }).click();
  await shop.getByRole('searchbox', { name: '상품 찾기' }).fill('사진 과자');
  await expect(button(shop, '사진 과자 재고 미확인').getByRole('img', { name: '상품 사진' })).toBeVisible();
});

test('상품 고치기: 이름, 카테고리, 판매가, 1박스 개수', async ({ shop }) => {
  await openScan(shop, '8800000000145');
  await button(shop, '고치기').click();
  await textbox(shop, '이름').fill('진한 초코 파이');
  await textbox(shop, '판매가').fill('5.9x');
  await textbox(shop, '1박스 개수').fill('8');
  await button(shop, '저장').click();
  await expect(shop.getByRole('alert')).toHaveText('판매가는 숫자로 넣어 주세요');
  await textbox(shop, '판매가').fill('5.9');
  await button(shop, /^카테고리/).click();
  await button(shop, /^음료/).click();
  await button(shop, '커피와 차').click();
  await button(shop, '저장').click();
  await expect(shop.getByRole('heading', { name: '진한 초코 파이' })).toBeVisible();
  await expect(shop.getByText('3박스, 1박스에 8개')).toBeVisible();
  await button(shop, '고치기').click();
  await expect(textbox(shop, '판매가')).toHaveValue('5.90');
  await expect(button(shop, '카테고리, 음료, 커피와 차')).toBeVisible();
});

test('바코드를 떼면 새 상품이 되고, 다른 상품으로 옮길 수도 있다', async ({ shop }) => {
  await openScan(shop, '8800000000213');
  await button(shop, '고치기').click();
  await button(shop, '036000291452 떼기').click();
  await button(shop, '새 상품으로 떼기').click();
  await expect(shop.getByRole('status')).toContainText('새 상품으로 뗐어요');
  await expect(button(shop, '036000291452 떼기')).toHaveCount(0);
  await button(shop, '뒤로').click();
  await expect(shop.getByText('바코드 1개')).toBeVisible();
  await button(shop, '다음 스캔').click();
  await scan(shop, '036000291452');
  await expect(textbox(shop, '지금 개수')).toHaveValue('');
  await button(shop, '고치기').click();
  await button(shop, '036000291452 떼기').click();
  await button(shop, '다른 상품으로 옮기기').click();
  await shop.getByRole('searchbox', { name: '상품 찾기' }).fill('배 주스');
  await button(shop, '배 주스 238ml 1,240개').click();
  await button(shop, '옮기기').click();
  await expect(shop.getByRole('heading', { name: '배 주스' })).toBeVisible();
  await expect(shop.getByText('바코드 2개 묶임')).toBeVisible();
});

test('판매 중지하면 목록에서 빠지고 다시 팔 수 있다', async ({ shop }) => {
  await openScan(shop, '8800000000121');
  await button(shop, '고치기').click();
  await button(shop, '판매 중지').click();
  await shop.getByRole('dialog').getByRole('button', { name: '판매 중지' }).click();
  await expect(shop.getByText('판매 중지한 상품이에요')).toBeVisible();
  await button(shop, '다시 팔기').click();
  await expect(shop.getByText('판매 중지한 상품이에요')).toHaveCount(0);
});

test('잘못 등록한 상품은 완전히 지운다', async ({ shop }) => {
  await openScan(shop, '8800000000121');
  await button(shop, '고치기').click();
  await button(shop, '완전 삭제').click();
  const ask = shop.getByRole('dialog', { name: '바삭 감자칩 완전히 지울까요?' });
  await expect(ask).toContainText('64개 남아 있음');
  await expect(ask).toContainText('되돌릴 수 없어요.');
  await ask.getByRole('button', { name: '완전 삭제' }).click();
  await expect(shop.getByRole('status')).toContainText('바삭 감자칩 지움');
  await scan(shop, '8800000000121');
  await expect(shop.getByRole('heading', { name: '처음 보는 바코드예요' })).toBeVisible();
});

test('발주한 상품은 완전히 못 지우고, 왜 그런지와 함께 판매 중지를 권한다', async ({ shop }) => {
  await orderByPhone(shop, '얼큰 라면');
  await openScan(shop, '8800000000213');
  await button(shop, '고치기').click();
  await button(shop, '완전 삭제').click();
  const ask = shop.getByRole('dialog', { name: '얼큰 라면은 완전히 지울 수 없어요' });
  await expect(ask).toContainText('발주 1번');
  await expect(ask).toContainText('지우면 지난 발주와 가격 기록이 안 맞게 돼요. 판매 중지하면 목록에서는 똑같이 사라져요.');
  await ask.getByRole('button', { name: '판매 중지하기' }).click();
  await expect(shop.getByRole('status')).toContainText('얼큰 라면 판매 중지함');
  await expect(shop.getByText('판매 중지한 상품이에요')).toBeVisible();
  await button(shop, '고치기').click();
  await button(shop, '완전 삭제').click();
  await expect(ask).toContainText('이미 판매를 중지해서 목록에는 안 나와요.');
  await expect(ask.getByRole('button', { name: '판매 중지하기' })).toHaveCount(0);
});

test('바코드가 없는 상품도 등록한다', async ({ shop }) => {
  await button(shop, '스캔').click();
  await button(shop, '번호 직접 입력').click();
  await expect(button(shop, '찾기')).toBeDisabled();
  await button(shop, '바코드 없는 상품 등록').click();
  await textbox(shop, '이름').fill('배 (낱개)');
  await button(shop, '등록하기').click();
  await expect(shop.getByRole('heading', { name: '배 (낱개)' })).toBeVisible();
  await expect(shop.getByText('바코드 없음')).toBeVisible();
});

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';

test('거래처 상품을 새 상품으로 떼면 산 기록도 따라간다', async ({ shop }) => {
  await openScan(shop, '8800000000213');
  await expect(shop.getByTestId('bought')).toHaveCount(2);
  await button(shop, '고치기').click();
  await button(shop, '다라유통 얼큰 라면 떼기').click();
  await button(shop, '새 상품으로 떼기').click();
  await expect(button(shop, '다라유통 얼큰 라면 떼기')).toHaveCount(0);
  await button(shop, '뒤로').click();
  await expect(shop.getByTestId('bought')).toHaveCount(1);
});

test('묻는 창에서 서버가 거절하면 그 창 위에 이유가 보인다', async ({ shop }) => {
  await openScan(shop, '8800000000121');
  await button(shop, '고치기').click();
  await shop.route('**/stop', (route) => route.fulfill({ status: 409, json: { code: 'merged', message: '다른 상품과 묶였어요. 다시 열어 주세요.' } }));
  await button(shop, '판매 중지').click();
  await shop.getByRole('dialog').getByRole('button', { name: '판매 중지' }).click();
  await expectReadable(shop.getByText('다른 상품과 묶였어요. 다시 열어 주세요.'));
});

test('등록한 답을 못 받아서 다시 눌러도 상품은 하나만 생긴다', async ({ shop }) => {
  await button(shop, '스캔').click();
  await button(shop, '번호 직접 입력').click();
  await button(shop, '바코드 없는 상품 등록').click();
  await textbox(shop, '이름').fill('시골 된장찌개');
  const listen = await loseAnswers(shop, '**/api/products');
  await button(shop, '등록하기').click();
  await expect(shop.getByRole('alert')).toHaveText('됐는지 확인 못 했어요. 다시 연결되면 봐 주세요.');
  await listen();
  await expect(button(shop, '등록하기')).toBeEnabled();
  await button(shop, '등록하기').click();
  await expect(shop.getByRole('heading', { name: '시골 된장찌개' })).toBeVisible();
  expect(await found(shop, '시골 된장찌개')).toHaveLength(1);
});
