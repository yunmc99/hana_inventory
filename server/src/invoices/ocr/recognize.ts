import { Tensor } from 'onnxruntime-node';
import type { Box } from './box';
import type { Picture } from './detect';
import type { Models } from './models';

const HEIGHT = 48;
const LONGEST = 2400;
const TOGETHER = 4;

export interface Read {
  box: Box;
  t: string;
  sure: number;
}

/** The part of the picture under a box, made level and 48 pixels high. */
function cut({ data, width, height }: Picture, box: Box) {
  const long = Math.max(8, Math.min(LONGEST, Math.round((box.w / box.h) * HEIGHT)));
  const [cos, sin] = [Math.cos(box.tilt), Math.sin(box.tilt)];
  const out = new Float32Array(3 * HEIGHT * long);
  const size = HEIGHT * long;
  for (let row = 0; row < HEIGHT; row++) {
    for (let column = 0; column < long; column++) {
      const along = ((column + 0.5) / long - 0.5) * box.w;
      const across = ((row + 0.5) / HEIGHT - 0.5) * box.h;
      const x = Math.max(0, Math.min(width - 1.001, box.x + along * cos - across * sin - 0.5));
      const y = Math.max(0, Math.min(height - 1.001, box.y + along * sin + across * cos - 0.5));
      const [left, top] = [Math.floor(x), Math.floor(y)];
      const [fx, fy] = [x - left, y - top];
      const at = (top * width + left) * 3;
      for (let c = 0; c < 3; c++) {
        const i = at + 2 - c;
        const above = data[i]! * (1 - fx) + data[i + 3]! * fx;
        const below = data[i + width * 3]! * (1 - fx) + data[i + width * 3 + 3]! * fx;
        out[c * size + row * long + column] = (above * (1 - fy) + below * fy) / 127.5 - 1;
      }
    }
  }
  return { out, long };
}

/** What each box says. Boxes that say nothing are left out. */
export async function readBoxes({ recognize, letters }: Models, picture: Picture, boxes: Box[]): Promise<Read[]> {
  // Boxes of about the same length go together, so that little of the input is empty.
  const order = [...boxes].sort((a, b) => a.w / a.h - b.w / b.h);
  const reads: Read[] = [];
  for (let from = 0; from < order.length; from += TOGETHER) {
    const group = order.slice(from, from + TOGETHER).map((box) => ({ box, ...cut(picture, box) }));
    const long = Math.max(320, Math.ceil(Math.max(...group.map((g) => g.long)) / 8) * 8);
    const input = new Float32Array(group.length * 3 * HEIGHT * long);
    group.forEach(({ out, long: own }, n) => {
      for (let line = 0; line < 3 * HEIGHT; line++) input.set(out.subarray(line * own, (line + 1) * own), (n * 3 * HEIGHT + line) * long);
    });
    const answer = await recognize.run({ [recognize.inputNames[0]!]: new Tensor('float32', input, [group.length, 3, HEIGHT, long]) });
    const { data, dims } = answer[recognize.outputNames[0]!]!;
    const [, steps, choices] = dims as [number, number, number];
    group.forEach(({ box }, n) => {
      const said = spell((data as Float32Array).subarray(n * steps * choices, (n + 1) * steps * choices), choices, letters);
      if (said.t.trim()) reads.push({ box, ...said });
    });
  }
  return reads;
}

/** The model answers for every thin slice. The same letter twice in a row is one letter, unless a slice of nothing is in between. */
function spell(chances: Float32Array, choices: number, letters: string[]): { t: string; sure: number } {
  let [t, sum, count, last] = ['', 0, 0, 0];
  for (let at = 0; at < chances.length; at += choices) {
    let best = 0;
    for (let i = 1; i < choices; i++) if (chances[at + i]! > chances[at + best]!) best = i;
    if (best && best !== last) {
      t += letters[best] ?? '';
      sum += chances[at + best]!;
      count++;
    }
    last = best;
  }
  return { t, sure: count ? sum / count : 0 };
}
