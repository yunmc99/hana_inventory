import type { Word } from '@hana/core';
import sharp, { type Sharp } from 'sharp';
import { openPdf, pageImage, pageWords } from '../../files/pdf';
import type { Box } from './box';
import { findWords, type Picture } from './detect';
import type { Models } from './models';
import { readBoxes } from './recognize';

/** Shorter sides: of the picture words are read from, and of the one people look at. */
const READING = 2600;
const LOOKING = 1600;
const SURE = 0.5;

export interface PageRead {
  /** In pixels of a page `width` by `height`. */
  words: Word[];
  width: number;
  height: number;
  /** A JPEG of the page, upright. */
  image: Buffer;
}

async function draw(picture: Sharp): Promise<Picture> {
  const { data, info } = await picture
    .resize({ width: READING, height: READING, fit: 'outside', withoutEnlargement: true })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

const raw = ({ data, width, height }: Picture) => sharp(data, { raw: { width, height, channels: 3 } });

const looking = (picture: Picture) => raw(picture).resize({ width: LOOKING, height: LOOKING, fit: 'outside', withoutEnlargement: true }).jpeg({ quality: 76 }).toBuffer();

export async function readPhoto(models: Models, photo: Buffer): Promise<PageRead> {
  let picture = await draw(sharp(photo).rotate());
  let boxes = await findWords(models, picture);
  const turn = await whichWay(models, picture, boxes);
  if (turn) {
    picture = await draw(raw(picture).rotate(turn));
    boxes = await findWords(models, picture);
  }
  const reads = await readBoxes(models, picture, boxes);
  const words = reads.filter((r) => r.sure > SURE).map(({ box, t, sure }): Word => ({ ...box, t, sure }));
  return { words, width: picture.width, height: picture.height, image: await looking(picture) };
}

/** How far to turn the picture, clockwise, for its words to stand upright. */
async function whichWay(models: Models, picture: Picture, boxes: Box[]): Promise<0 | 90 | 180 | 270> {
  const long = (b: Box) => Math.max(b.w, b.h) / Math.min(b.w, b.h) > 2;
  const lying = boxes.filter((b) => long(b) && b.h > b.w);
  const standing = boxes.filter((b) => long(b) && b.w > b.h);
  const sideways = lying.length > standing.length;
  const some = (sideways ? lying : standing).sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 12);
  const facing = async (quarter: number) => {
    const turned = some.map((b) => (sideways ? { ...b, w: b.h, h: b.w, tilt: b.tilt + quarter } : { ...b, tilt: b.tilt + quarter }));
    return (await readBoxes(models, picture, turned)).reduce((sum, r) => sum + r.sure, 0);
  };
  // Words that run down the picture are level after a quarter turn back, words that run up after one the other way.
  if (sideways) return (await facing(Math.PI / 2)) > (await facing(-Math.PI / 2)) ? 270 : 90;
  return (await facing(0)) >= (await facing(Math.PI)) ? 0 : 180;
}

/** Page `n` of a PDF, counted from 1. The words a program wrote are taken as they are; a page that is only a picture is read like a photo. */
export async function readPdfPage(models: () => Promise<Models>, pdf: Buffer, n: number): Promise<PageRead> {
  const doc = await openPdf(pdf);
  try {
    const { image, width, height } = await pageImage(doc, n, LOOKING);
    const words = await pageWords(doc, n, LOOKING);
    if (words) return { words, width, height, image: await sharp(image).jpeg({ quality: 82 }).toBuffer() };
    return readPhoto(await models(), (await pageImage(doc, n, READING)).image);
  } finally {
    await doc.loadingTask.destroy();
  }
}
