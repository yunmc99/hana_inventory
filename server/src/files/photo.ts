import type { Area, PhotoProblem } from '@hana/core';
import sharp from 'sharp';

// Measured on 17 photos of real invoices: every part with print is above 0.22, and falls below 0.17 once it is too blurry to read.
const BLURRY = 0.17;
/** A part has print when this much of it is still lively on a picture a quarter of the size. */
const PRINT = 0.15;
const LIVELY = 18;
/** How bright the paper is, of 255. A usable photo has about 175. */
const DARK = 90;
const [ACROSS, DOWN] = [6, 8];

interface Grey {
  width: number;
  height: number;
  data: Buffer;
}

async function grey(photo: Buffer, side: number): Promise<Grey> {
  const { data, info } = await sharp(photo)
    .greyscale()
    .resize({ width: side, height: side, fit: 'outside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
}

/** How much neighbouring points differ in one cell, on average, and how much of the cell is lively. */
function edges({ width, height, data }: Grey, [column, columns]: number[], [row, rows]: number[]) {
  const from = (n: number, of: number, size: number) => Math.max(1, Math.floor((size * n) / of));
  const to = (n: number, of: number, size: number) => Math.min(size - 1, Math.floor((size * (n + 1)) / of));
  let sum = 0;
  let lively = 0;
  let count = 0;
  for (let y = from(row!, rows!, height); y < to(row!, rows!, height); y++) {
    for (let x = from(column!, columns!, width); x < to(column!, columns!, width); x++) {
      const i = y * width + x;
      const edge = Math.abs(4 * data[i]! - data[i - 1]! - data[i + 1]! - data[i - width]! - data[i + width]!);
      sum += edge;
      if (edge > LIVELY) lively++;
      count++;
    }
  }
  return count ? { mean: sum / count, lively: lively / count } : { mean: 0, lively: 0 };
}

const brightness = ({ data }: Grey) => {
  const sorted = Buffer.from(data).sort();
  return sorted[Math.floor(sorted.length * 0.8)] ?? 0;
};

/**
 * Whether a photo is worth reading. Print that is sharp has far more detail on the big picture than on the small one;
 * print that is blurry looks the same on both. A part without print says nothing, but a photo without any sharp print cannot be read.
 * `area` is where the blurry print is; null when that is everywhere.
 */
export async function checkPhoto(photo: Buffer): Promise<{ problem: PhotoProblem | null; area: Area | null }> {
  const [fine, coarse] = await Promise.all([grey(photo, 1300), grey(photo, 325)]);
  if (brightness(coarse) < DARK) return { problem: 'dark', area: null };
  const [columns, rows] = fine.width < fine.height ? [ACROSS, DOWN] : [DOWN, ACROSS];
  const blurry: Area[] = [];
  let readable = false;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const small = edges(coarse, [column, columns], [row, rows]);
      if (small.lively < PRINT) continue;
      if (edges(fine, [column, columns], [row, rows]).mean / small.mean < BLURRY) blurry.push({ x: column / columns, y: row / rows, w: 1 / columns, h: 1 / rows });
      else readable = true;
    }
  }
  if (!readable) return { problem: 'blurry', area: null };
  return blurry.length ? { problem: 'blurry', area: around(blurry) } : { problem: null, area: null };
}

function around(areas: Area[]): Area {
  const x = Math.min(...areas.map((a) => a.x));
  const y = Math.min(...areas.map((a) => a.y));
  return { x, y, w: Math.max(...areas.map((a) => a.x + a.w)) - x, h: Math.max(...areas.map((a) => a.y + a.h)) - y };
}
