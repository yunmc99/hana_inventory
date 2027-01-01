import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { invoicePhoto } from '../server/test/fixtures/invoice';
import { expect, openMenu, test } from './fixtures';
import { button, photo, printed } from './papers';

const good = invoicePhoto({ made: { date: printed(3) } });

/** Takes a photo with the phone's own camera, which a browser opens for a file field that says so. */
async function shoot(page: Page, taken: Buffer) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, '사진 찍기').click()]);
  expect(await chooser.element().getAttribute('capture')).toBe('environment');
  await chooser.setFiles([photo(taken)]);
}
async function openCamera(page: Page) {
  await openMenu(page, '입고');
  await button(page, '사진 찍기').click();
  await expect(button(page, '사진 고르기')).toBeVisible();
}

test('휴대폰 브라우저에서도 카메라로 바로 찍고, 이어서 다음 장을 찍는다', async ({ home }) => {
  await openCamera(home);
  await shoot(home, await good);
  await expect(button(home, '찍은 사진 1장')).toBeVisible();
  await shoot(home, await good);
  await expect(button(home, '찍은 사진 2장')).toBeVisible();
  await expect(button(home, '다 찍음')).toBeEnabled();
});

test('아이폰의 큰 사진도 비지 않고, 눕혀 찍혀도 바로 선 채로 작아진다', async ({ home }) => {
  // An iPhone draws nothing on a canvas larger than this.
  await home.evaluate(() => {
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...what: unknown[]) {
      if (this.canvas.width * this.canvas.height <= 4096 * 4096) draw.apply(this, what as Parameters<typeof draw>);
    };
  });
  const large = await sharp(await good).resize(4284, 5712, { fit: 'fill' }).toBuffer();
  await openCamera(home);
  await shoot(home, await sharp(large).rotate(270).withMetadata({ orientation: 6 }).jpeg().toBuffer());
  const sent = button(home, '찍은 사진 1장').locator('img');
  // First the photo itself is shown, and then the one that was sent.
  await expect.poll(() => sent.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]), { timeout: 15_000 }).toEqual([2600, 3467]);
  const made = await sent.evaluate(async (img: HTMLImageElement) => [...new Uint8Array(await (await fetch(img.src)).arrayBuffer())]);
  const small = sharp(Buffer.from(made));
  expect(await small.metadata()).toMatchObject({ format: 'jpeg', width: 2600, height: 3467 });
  expect((await small.stats()).channels[0]!.stdev).toBeGreaterThan(10);
});

test('상품 사진도 뒤쪽 카메라로 바로 찍는다', async ({ shop }) => {
  await button(shop, '스캔').click();
  await button(shop, '번호 직접 입력').click();
  await shop.getByRole('textbox', { name: '바코드 번호' }).fill('8800000000145');
  await button(shop, '찾기').click();
  await button(shop, '고치기').click();
  await button(shop, '사진 넣기').click();
  const [chooser] = await Promise.all([shop.waitForEvent('filechooser'), button(shop, '사진 찍기').click()]);
  expect(await chooser.element().getAttribute('capture')).toBe('environment');
});
