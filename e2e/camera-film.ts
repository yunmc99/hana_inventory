import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [W, H] = [720, 1280];
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const turned = (bits: string) => [...bits].map((b) => (b === '1' ? '0' : '1')).join('');
const SIDES = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** The bars of an EAN-13. Twelve digits make the UPC that is printed in America. */
export function bars(code: string): string {
  const digits = [...code.padStart(13, '0')].map(Number);
  const right = (d: number) => turned(L[d]!);
  const left = digits.slice(1, 7).map((d, i) => (SIDES[digits[0]!]![i] === 'L' ? L[d]! : [...right(d)].reverse().join('')));
  return `101${left.join('')}01010${digits.slice(7).map(right).join('')}101`;
}

/** What a phone's camera sees: goods with bars on them. Chromium plays it as its camera. `y` is the middle of the bars, from the top. */
export function film(name: string, goods: { code: string; y: number }[]): string {
  const light = Buffer.alloc(W * H, 120);
  const bar = 3;
  for (const { code, y } of goods) {
    const row = Buffer.alloc(W, 120);
    const all = bars(code);
    const from = Math.round((W - all.length * bar) / 2);
    row.fill(235, from - 12 * bar, from + (all.length + 12) * bar);
    [...all].forEach((b, i) => b === '1' && row.fill(20, from + i * bar, from + (i + 1) * bar));
    for (let line = y - 70; line < y + 70; line++) row.copy(light, line * W);
  }
  const frame = Buffer.concat([Buffer.from('FRAME\n'), light, Buffer.alloc((W * H) / 2, 128)]);
  const dir = join(import.meta.dirname, '../test-results/film');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${name}-${process.pid}.y4m`);
  writeFileSync(path, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`), frame, frame, frame]));
  return path;
}
