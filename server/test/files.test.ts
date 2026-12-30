import { writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { openPdf, pageImage, pageWords } from '../src/files/pdf';
import { checkPhoto } from '../src/files/photo';
import { GANA, invoicePdf, invoicePhoto, scanPdf } from './fixtures/invoice';
import { type TestApp, testApp } from './helpers';

let t: TestApp;
beforeAll(async () => {
  t = await testApp();
});
afterAll(() => t.close());

const send = (at: string, name: string, bytes: Buffer) => {
  const form = new FormData();
  form.append(name, new Blob([new Uint8Array(bytes)]), 'file');
  return t.upload(at, form);
};

test('깨끗한 사진은 problem null, 어두운 사진은 dark', async () => {
  expect(await checkPhoto(await invoicePhoto())).toEqual({ problem: null, area: null });
  expect(await checkPhoto(await invoicePhoto({ light: 0.35 }))).toMatchObject({ problem: 'dark', area: null });
});

test('흐린 사진은 blurry이고, 한쪽만 흐리면 그 자리를 알려 준다', async () => {
  expect((await checkPhoto(await invoicePhoto({ blur: 5 }))).problem).toBe('blurry');

  const good = await invoicePhoto();
  const { width, height } = await sharp(good).metadata();
  const box = { left: 0, top: Math.round(height / 4), width: Math.round(width / 2), height: Math.round(height / 4) };
  const smeared = await sharp(good).extract(box).blur(6).toBuffer();
  const { problem, area } = await checkPhoto(await sharp(good).composite([{ input: smeared, left: box.left, top: box.top }]).jpeg().toBuffer());
  expect(problem).toBe('blurry');
  expect(area!.x + area!.w).toBeLessThan(0.7);
  expect(area!.y).toBeGreaterThan(0.1);
  expect(area!.y + area!.h).toBeLessThan(0.65);
});

test('올린 사진은 바로 세우고, 짧은 쪽 2,600px 이하로 보관한다', async () => {
  const lying = await sharp({ create: { width: 5200, height: 3000, channels: 3, background: '#ddd' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const res = await send('/api/photos', 'photo', lying);
  expect(res.statusCode).toBe(200);
  expect(res.json()).toMatchObject({ width: 2600, height: 4507, problem: null });
  const file = await t.get(`/api/files/${res.json().photoId}`);
  expect(await sharp(file.rawPayload).metadata()).toMatchObject({ format: 'jpeg', width: 2600, height: 4507 });
});

test('글자가 든 PDF는 쪽수와 hasText true, 그림만 든 PDF는 false', async () => {
  const res = await send('/api/pdfs', 'pdf', invoicePdf([GANA, GANA]));
  expect(res.json()).toMatchObject({ pages: 2, hasText: true });
  expect((await t.get(`/api/files/${res.json().pdfId}`)).headers['content-type']).toBe('application/pdf');
  expect((await send('/api/pdfs', 'pdf', await scanPdf())).json()).toMatchObject({ pages: 1, hasText: false });
});

test('PDF 글자의 자리는 그 쪽 그림의 픽셀이다', async () => {
  const doc = await openPdf(invoicePdf());
  const { image, width, height } = await pageImage(doc, 1, 1224);
  expect([width, height]).toEqual([1224, 1584]);
  const words = await pageWords(doc, 1, 1224);
  const code = words!.find((w) => w.t === 'NS2140')!;
  // Written at 40, 172 on a page 612 wide, ten points high.
  expect(code.x - code.w / 2).toBeCloseTo(80, 0);
  expect(code.y).toBeGreaterThan(326);
  expect(code.y).toBeLessThan(346);
  expect(code).toMatchObject({ tilt: 0, sure: 1 });
  // There is ink where the word is.
  const { channels } = await sharp(image).extract({ left: Math.round(code.x - code.w / 2), top: Math.round(code.y - code.h / 2), width: Math.round(code.w), height: Math.round(code.h) }).stats();
  expect(channels[0]!.min).toBeLessThan(80);
  if (process.env.LOOK) writeFileSync(`${process.env.LOOK}/pdf.png`, image);
});

test('비밀번호 걸린 PDF는 400', async () => {
  const res = await send('/api/pdfs', 'pdf', invoicePdf([GANA], { locked: true }));
  expect(res.statusCode).toBe(400);
  expect(res.json().message).toBe('PDF에 비밀번호가 걸려 있어요. 비밀번호 없는 파일로 다시 받아 주세요.');
});

test('사진도 PDF도 아니면 400, 30장이 넘거나 20MB가 넘으면 413', async () => {
  const photo = await send('/api/photos', 'photo', Buffer.from('hello'));
  expect([photo.statusCode, photo.json().message]).toEqual([400, '사진 파일이 아니에요.']);
  const wrong = await send('/api/pdfs', 'pdf', Buffer.from('hello'));
  expect([wrong.statusCode, wrong.json().message]).toEqual([400, 'PDF 파일이 아니에요.']);
  const long = await send('/api/pdfs', 'pdf', invoicePdf(Array(31).fill(GANA)));
  expect([long.statusCode, long.json().message]).toEqual([413, 'PDF가 너무 길어요. 30장까지 돼요.']);
  expect((await send('/api/photos', 'photo', Buffer.alloc(21 * 1024 * 1024))).statusCode).toBe(413);
});
