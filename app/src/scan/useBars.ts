import { type RefObject, useEffect, useRef } from 'react';
import type { ReaderOptions } from 'zxing-wasm/reader';
import program from 'zxing-wasm/reader/zxing_reader.wasm';
import { cover, looks } from './looks';
import type { Point, Seen } from './pickCode';

const KINDS: ReaderOptions = { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'ITF14', 'Code128'], maxNumberOfSymbols: 8 };
/** Lets the picture move on between two looks. */
const REST = 60;

/** iPhone browsers cannot read barcodes by themselves, so this loads a reader, from our own server and only once. */
let reader: Promise<typeof import('zxing-wasm/reader')> | undefined;
const load = () =>
  (reader ??= import('zxing-wasm/reader').then(
    async (zxing) => {
      await zxing.prepareZXingModule({ overrides: { locateFile: () => program }, fireImmediately: true });
      return zxing;
    },
  ).catch((error) => {
    reader = undefined; // without a connection: the next look tries again
    throw error;
  }));

/** Reads the barcodes in the part of `video` that is on the screen. The picture never leaves the phone. */
export function useBars(video: RefObject<HTMLVideoElement | null>, on: boolean, see: (one: Seen) => void) {
  const tell = useRef(see);
  tell.current = see;
  useEffect(() => void load().catch(() => {}), []);

  useEffect(() => {
    if (!on) return;
    let left = false;
    let timer: ReturnType<typeof setTimeout>;
    let n = 0;
    let before: string[][] = [];
    const canvas = document.createElement('canvas');
    const pen = canvas.getContext('2d', { willReadFrequently: true })!;

    const look = async () => {
      const el = video.current;
      if (!el?.videoWidth || !el.clientWidth) return;
      const { readBarcodes } = await load();
      const part = cover({ width: el.videoWidth, height: el.videoHeight }, { width: el.clientWidth, height: el.clientHeight });
      const { width, height, angle, size, place } = looks(part)[n++ % 2]!;
      [canvas.width, canvas.height] = [width, height]; // this also wipes it
      pen.translate(width / 2, height / 2);
      pen.rotate(angle);
      pen.drawImage(el, part.x + (part.width - size.width) / 2, part.y + (part.height - size.height) / 2, size.width, size.height, -size.width / 2, -size.height / 2, size.width, size.height);
      const found = await readBarcodes(pen.getImageData(0, 0, width, height), KINDS);
      if (left) return;
      const scale = el.clientWidth / part.width;
      const corner = (p: Point) => {
        const { x, y } = place(p);
        return { x: x * scale, y: y * scale };
      };
      // Half a barcode can look like a shorter one, so only what was seen a moment ago as well counts.
      for (const { text, position: p } of found) if (before.flat().includes(text)) tell.current({ data: text, corners: [p.topLeft, p.topRight, p.bottomRight, p.bottomLeft].map(corner) });
      before = [...before.slice(-1), found.map((f) => f.text)];
    };
    const go = () =>
      look()
        .catch(() => {})
        .finally(() => !left && (timer = setTimeout(go, REST)));
    void go();
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [on]);
}
