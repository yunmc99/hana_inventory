import sharp from 'sharp';
import { afterAll, expect, test } from 'vitest';
import { boxOf } from '../src/invoices/ocr/box';
import { pageReader } from '../src/invoices/ocr/pool';
import { invoicePhoto, missing } from './fixtures/invoice';

const reader = pageReader();
afterAll(() => reader.close());

const LONG = 60_000;

test('boxOf: 10도 기운 40×10 네모의 점들에서 폭 40, 높이 10, 기울기 10도', () => {
  const [c, s] = [Math.cos(Math.PI / 18), Math.sin(Math.PI / 18)];
  const points: [number, number][] = [];
  for (let u = -20; u <= 20; u++) for (let v = -5; v <= 5; v++) points.push([100 + u * c - v * s, 60 + u * s + v * c]);
  const box = boxOf(points)!;
  expect([box.x, box.y, box.w, box.h].map(Math.round)).toEqual([100, 60, 40, 10]);
  expect((box.tilt * 180) / Math.PI).toBeCloseTo(10, 1);
  expect(boxOf([[1, 1], [2, 2]])).toBeNull();
});

test('3도 기울게 찍은 사진에서 코드와 돈을 그대로 읽고, 글자 자리는 기울기를 안다', { timeout: LONG }, async () => {
  const page = await reader.photo(await invoicePhoto({ tilt: 3 }));
  expect(missing(page.words)).toEqual([]);
  const code = page.words.find((w) => w.t.startsWith('NS2140'))!;
  expect((code.tilt * 180) / Math.PI).toBeGreaterThan(1.5);
  expect((code.tilt * 180) / Math.PI).toBeLessThan(4.5);
  expect(code.x).toBeLessThan(page.width / 2);
  expect(code.sure).toBeGreaterThan(0.8);
});

test('옆으로 눕거나 거꾸로 선 사진은 바로 세워서 읽고, 바로 선 그림을 준다', { timeout: LONG }, async () => {
  for (const turn of [90, 180, 270]) {
    const page = await reader.photo(await invoicePhoto({ turn }));
    expect(missing(page.words)).toEqual([]);
    expect(page.width).toBeLessThan(page.height);
    const code = page.words.find((w) => w.t.startsWith('NS2140'))!;
    const total = page.words.find((w) => w.t.includes('523.75'))!;
    expect(code.x).toBeLessThan(total.x);
    expect(code.y).toBeLessThan(total.y);
    const { width, height, format } = await sharp(page.image).metadata();
    expect(format).toBe('jpeg');
    expect(width / height).toBeCloseTo(page.width / page.height, 2);
    expect(Math.min(width, height)).toBeLessThanOrEqual(1600);
  }
});
