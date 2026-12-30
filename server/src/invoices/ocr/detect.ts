import { Tensor } from 'onnxruntime-node';
import sharp from 'sharp';
import { type Box, boxOf } from './box';
import type { Models } from './models';

/** The shorter side while looking for words. */
const SIDE = 1600;
const [ON, KEEP, GROW] = [0.3, 0.5, 1.6];
// The order the model learned its colours in: blue, green, red.
const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];

export interface Picture {
  data: Buffer;
  width: number;
  height: number;
}

/** Where the words are, in pixels of `picture`. */
export async function findWords({ detect }: Models, picture: Picture): Promise<Box[]> {
  const scale = SIDE / Math.min(picture.width, picture.height);
  const [width, height] = [picture.width, picture.height].map((n) => Math.max(32, Math.round((n * scale) / 32) * 32)) as [number, number];
  const small = await sharp(picture.data, { raw: { width: picture.width, height: picture.height, channels: 3 } })
    .resize(width, height, { fit: 'fill' })
    .raw()
    .toBuffer();
  const size = width * height;
  const input = new Float32Array(size * 3);
  for (let i = 0; i < size; i++) for (let c = 0; c < 3; c++) input[c * size + i] = (small[i * 3 + 2 - c]! / 255 - MEAN[c]!) / SPREAD[c]!;
  const answer = await detect.run({ [detect.inputNames[0]!]: new Tensor('float32', input, [1, 3, height, width]) });
  const chance = answer[detect.outputNames[0]!]!.data as Float32Array;
  const [across, down] = [picture.width / width, picture.height / height];
  return patches(chance, width, height).map((b) => ({ ...b, x: b.x * across, y: b.y * down, w: b.w * across, h: b.h * down }));
}

/** Every patch the model is sure enough about, as a box a little larger than the patch. */
function patches(chance: Float32Array, width: number, height: number): Box[] {
  const on = new Uint8Array(chance.length);
  // Each point also lights its right and lower neighbours, so that a letter with a thin gap stays one patch.
  chance.forEach((p, i) => {
    if (p <= ON) return;
    const [right, below] = [(i + 1) % width > 0, i + width < chance.length];
    on[i] = 1;
    if (right) on[i + 1] = 1;
    if (below) on[i + width] = 1;
    if (right && below) on[i + width + 1] = 1;
  });
  const boxes: Box[] = [];
  const waiting = new Int32Array(chance.length);
  for (let start = 0; start < on.length; start++) {
    if (on[start] !== 1) continue;
    let [n, count, sum] = [0, 0, 0];
    const outline: [number, number][] = [];
    waiting[n++] = start;
    on[start] = 2;
    while (n) {
      const at = waiting[--n]!;
      const [x, y] = [at % width, Math.floor(at / width)];
      count++;
      sum += chance[at]!;
      let edge = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const inside = x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height;
          const next = at + dy * width + dx;
          if (!inside || !on[next]) edge = true;
          else if (on[next] === 1) {
            on[next] = 2;
            waiting[n++] = next;
          }
        }
      }
      if (edge) outline.push([x, y]);
    }
    if (count < 12 || sum / count < KEEP) continue;
    const box = boxOf(outline);
    if (!box || Math.min(box.w, box.h) < 3) continue;
    const more = (box.w * box.h * GROW) / (box.w + box.h);
    boxes.push({ ...box, w: box.w + more, h: box.h + more });
  }
  return boxes;
}
