import { createHash } from 'node:crypto';
import type { PdfAdded, PhotoAdded } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { z } from 'zod';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { write } from '../once';
import { idParam } from '../params';
import { openPdf, pageWords } from './pdf';
import { checkPhoto } from './photo';

const NO_FILE = '없는 파일이에요.';
const MAX_PAGES = 30;
/** The shorter side of an invoice photo. Smaller, and the smallest print can no longer be read. */
const READING_SIDE = 2600;

export async function saveFile(tx: Tx, mime: string, bytes: Buffer, at: Date): Promise<string> {
  const { rows } = await tx.query<{ id: string }>('insert into file (mime, bytes, sha256, created_at) values ($1, $2, $3, $4) returning id', [
    mime,
    bytes,
    createHash('sha256').update(bytes).digest('hex'),
    at,
  ]);
  return rows[0]!.id;
}

/** Product photos are kept small. Redrawing them also drops the place and the phone a photo carries. */
export async function savePhoto(tx: Tx, photo: Buffer, at: Date): Promise<string> {
  const small = await sharp(photo)
    .rotate()
    .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer()
    .catch(noPhoto);
  return saveFile(tx, 'image/jpeg', small, at);
}

/** An invoice photo the way it is kept for reading: upright, and no larger than that needs. */
export const readingPhoto = (photo: Buffer) =>
  sharp(photo)
    .rotate()
    .resize({ width: READING_SIDE, height: READING_SIDE, fit: 'outside', withoutEnlargement: true })
    .jpeg({ quality: 88 })
    .toBuffer({ resolveWithObject: true })
    .catch(noPhoto);

const noPhoto = () => {
  throw new AppError('bad_photo', '사진 파일이 아니에요.');
};

export function fileRoutes(app: FastifyInstance) {
  write(app, 'POST', '/api/photos', z.object({ photo: z.instanceof(Buffer) }), async (tx, { photo }): Promise<PhotoAdded> => {
    const { data, info } = await readingPhoto(photo);
    return { photoId: await saveFile(tx, 'image/jpeg', data, app.now()), width: info.width, height: info.height, ...(await checkPhoto(data)) };
  });

  write(app, 'POST', '/api/pdfs', z.object({ pdf: z.instanceof(Buffer) }), async (tx, { pdf }): Promise<PdfAdded> => {
    const doc = await openPdf(pdf);
    try {
      if (doc.numPages > MAX_PAGES) throw new AppError('too_long', `PDF가 너무 길어요. ${MAX_PAGES}장까지 돼요.`, 413);
      const hasText = !!(await pageWords(doc, 1, 1000));
      return { pdfId: await saveFile(tx, 'application/pdf', pdf, app.now()), pages: doc.numPages, hasText };
    } finally {
      await doc.loadingTask.destroy();
    }
  });

  app.get('/api/files/:id', async (req, reply) => {
    const { rows } = await app.db.query<{ mime: string; bytes: Buffer }>('select mime, bytes from file where id = $1', [idParam(req, NO_FILE)]);
    if (!rows[0]) throw new AppError('not_found', NO_FILE, 404);
    // A file never changes: a new photo is a new id.
    return reply
      .headers({ 'content-type': rows[0].mime, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' })
      .send(rows[0].bytes);
  });
}
