import sharp from 'sharp';
import { expect, test } from './fixtures';

type Manifest = { name: string; display: string; start_url: string; icons: { src: string; sizes: string; purpose?: string }[] };

test('스토어 없이 홈 화면에 깔 수 있고, 깔면 주소창 없이 아이콘으로 열린다', async ({ page, request }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('하나마트 재고');
  const at = (rel: string) => page.locator(`link[rel="${rel}"]`).getAttribute('href');
  const sizeOf = async (src: string) => {
    const { width, height, hasAlpha } = await sharp(await (await request.get(src)).body()).metadata();
    return { size: `${width}x${height}`, hasAlpha };
  };

  const manifest: Manifest = await (await request.get((await at('manifest'))!)).json();
  expect(manifest).toMatchObject({ name: '하나마트 재고', display: 'standalone', start_url: '/' });
  for (const { src, sizes } of manifest.icons) expect((await sizeOf(src)).size).toBe(sizes);
  // An iPhone takes its icon from here, and paints see-through parts black.
  expect(await sizeOf((await at('apple-touch-icon'))!)).toEqual({ size: '180x180', hasAlpha: false });

  // What Chrome itself has against installing it. Every test browser is private, which is the only thing that may be left.
  const chrome = await page.context().newCDPSession(page);
  const { installabilityErrors } = await chrome.send('Page.getInstallabilityErrors');
  expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito')).toEqual([]);
});
