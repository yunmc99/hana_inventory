import { bars, film } from './camera-film';
import { expect, test } from './fixtures';
import { button, heading } from './papers';

// The middle one is a noodle. The other, at the edge of the picture, is a snack.
const camera = film('two', [{ code: '8800000000213', y: 640 }, { code: '8800000000114', y: 1130 }]);
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${camera}`] } });

test('휴대폰 브라우저에서도 바코드를 비추면 번호를 적지 않아도 가운데 상품이 열린다', async ({ shop, baseURL }) => {
  const others: string[] = [];
  shop.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith(baseURL!) && others.push(r.url()));
  await button(shop, '스캔').click();
  await expect(heading(shop, '얼큰 라면')).toBeVisible();
  // What reads the bars comes from our own server, and no picture leaves the phone.
  expect(others).toEqual([]);

  // The camera is let go while another screen is open, and it comes back.
  await expect(shop.locator('video')).toHaveCount(0);
  await button(shop, '다음 스캔').click();
  await expect.poll(() => shop.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
});

test('카메라를 허용하지 않으면 이유를 알려주고, 다시 켜면 읽는다', async ({ shop }) => {
  // The person says no the first time.
  await shop.evaluate(() => {
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    let asked = 0;
    navigator.mediaDevices.getUserMedia = (what) => (asked++ ? open(what) : Promise.reject(new DOMException('no', 'NotAllowedError')));
  });
  await button(shop, '스캔').click();
  await expect(shop.getByText('카메라를 쓸 수 없어요')).toBeVisible();
  await expect(button(shop, '번호 직접 입력')).toBeVisible();
  await button(shop, '카메라 켜기').click();
  await expect(heading(shop, '얼큰 라면')).toBeVisible();
});

test('비스듬히 놓인 바코드도 맞춰 대지 않고 읽는다', async ({ shop }) => {
  await shop.evaluate((all) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1080, height: 1920 });
    const pen = canvas.getContext('2d')!;
    const draw = () => {
      pen.resetTransform();
      pen.fillStyle = '#8a7f70';
      pen.fillRect(0, 0, 1080, 1920);
      pen.translate(540, 960);
      pen.rotate((40 * Math.PI) / 180);
      pen.fillStyle = 'white';
      pen.fillRect(-190, -80, 380, 160);
      pen.fillStyle = 'black';
      [...all].forEach((b, i) => b === '1' && pen.fillRect(i * 3 - (all.length * 3) / 2, -60, 3, 120));
      requestAnimationFrame(draw);
    };
    draw();
    navigator.mediaDevices.getUserMedia = async () => canvas.captureStream();
  }, bars('8800000000213'));
  await button(shop, '스캔').click();
  await expect(heading(shop, '얼큰 라면')).toBeVisible();
});
