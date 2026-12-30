import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Word } from '@hana/core';
import { createCanvas } from '@napi-rs/canvas';
import { getDocument, type PDFDocumentProxy, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { AppError } from '../errors';

const HOME = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));

/** Close it with `loadingTask.destroy()`. */
export async function openPdf(bytes: Buffer): Promise<PDFDocumentProxy> {
  return getDocument({
    data: new Uint8Array(bytes),
    standardFontDataUrl: join(HOME, 'standard_fonts/'),
    cMapUrl: join(HOME, 'cmaps/'),
    cMapPacked: true,
    disableFontFace: true,
    verbosity: 0,
  }).promise.catch((error: Error) => {
    if (error.name === 'PasswordException') throw new AppError('locked_pdf', 'PDF에 비밀번호가 걸려 있어요. 비밀번호 없는 파일로 다시 받아 주세요.');
    throw new AppError('bad_pdf', 'PDF 파일이 아니에요.');
  });
}

async function open(doc: PDFDocumentProxy, n: number, side: number) {
  const page = await doc.getPage(n);
  const { width, height } = page.getViewport({ scale: 1 });
  return { page, viewport: page.getViewport({ scale: side / Math.min(width, height) }) };
}

/** Draws page `n`, counted from 1, with its shorter side `side` pixels long. */
export async function pageImage(doc: PDFDocumentProxy, n: number, side: number): Promise<{ image: Buffer; width: number; height: number }> {
  const { page, viewport } = await open(doc, n, side);
  const [width, height] = [Math.round(viewport.width), Math.round(viewport.height)];
  const canvas = createCanvas(width, height);
  await page.render({ canvas: canvas as never, canvasContext: canvas.getContext('2d') as never, viewport }).promise;
  page.cleanup();
  return { image: canvas.toBuffer('image/png'), width, height };
}

/** The words a program wrote into page `n`, placed as on `pageImage` of the same size. Null for a page that is only a picture. */
export async function pageWords(doc: PDFDocumentProxy, n: number, side: number): Promise<Word[] | null> {
  const { page, viewport } = await open(doc, n, side);
  const { items } = await page.getTextContent();
  const words: Word[] = [];
  for (const item of items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const [a, b, c, d, x, y] = Util.transform(viewport.transform, item.transform) as [number, number, number, number, number, number];
    const tilt = Math.atan2(b, a);
    const w = item.width * viewport.scale;
    const h = Math.hypot(c, d);
    // The point it starts from is on the line the letters stand on. Capitals and digits reach about 0.7 of the height above it.
    const up = h * 0.35;
    words.push({ t: item.str.trim(), x: x + (w / 2) * Math.cos(tilt) + up * Math.sin(tilt), y: y + (w / 2) * Math.sin(tilt) - up * Math.cos(tilt), w, h, tilt: tilt || 0, sure: 1 });
  }
  page.cleanup();
  // A scanner may add a word or two, such as its own name.
  return words.length >= 10 ? words : null;
}
