import sharp from 'sharp';
import { afterAll, expect, test } from 'vitest';
import { pageReader, ReadError } from '../src/invoices/ocr/pool';
import { GANA, invoicePdf, invoicePhoto, missing, scanPdf } from './fixtures/invoice';

const reader = pageReader();
afterAll(() => reader.close());

const LONG = 60_000;

test('글자가 없는 사진은 words가 비어 있고 오류가 아니다', { timeout: LONG }, async () => {
  const empty = await sharp({ create: { width: 1200, height: 1600, channels: 3, background: '#ddd' } }).jpeg().toBuffer();
  expect((await reader.photo(empty)).words).toEqual([]);
});

test('글자가 든 PDF는 그 글자를 쓰고, 그림만 든 PDF는 사진처럼 읽는다', { timeout: LONG }, async () => {
  const written = await reader.pdfPage(invoicePdf([GANA, { ...GANA, number: 'GT-20419' }]), 2);
  expect(written.words.every((w) => w.sure === 1)).toBe(true);
  expect(written.words.some((w) => w.t.includes('GT-20419'))).toBe(true);
  expect((await sharp(written.image).metadata()).format).toBe('jpeg');

  const scanned = await reader.pdfPage(await scanPdf(), 1);
  expect(missing(scanned.words)).toEqual([]);
  expect(scanned.words.some((w) => w.sure < 1)).toBe(true);
});

test('읽는 프로세스가 죽으면 ReadError이고, 다음 장은 읽는다', { timeout: LONG }, async () => {
  const other = pageReader({ idle: 50 });
  try {
    const dying = other.photo(await invoicePhoto());
    const caught = dying.catch((e) => e);
    await new Promise((resolve) => setTimeout(resolve, 300));
    process.kill(other.pid()!, 'SIGKILL');
    expect(await caught).toBeInstanceOf(ReadError);
    expect(missing((await other.photo(await invoicePhoto())).words)).toEqual([]);
    // It gives its memory back when nobody has anything to read.
    await expect.poll(() => other.pid(), { timeout: 5000 }).toBeNull();
  } finally {
    await other.close();
  }
});

test('사진이 아닌 것과 너무 오래 걸리는 것은 ReadError', { timeout: LONG }, async () => {
  await expect(reader.photo(Buffer.from('nothing'))).rejects.toBeInstanceOf(ReadError);
  const hasty = pageReader({ timeout: 20 });
  await expect(hasty.photo(await invoicePhoto())).rejects.toBeInstanceOf(ReadError);
  await hasty.close();
});
