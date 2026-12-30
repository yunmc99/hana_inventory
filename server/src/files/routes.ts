import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { idParam } from '../params';

const NO_FILE = '없는 파일이에요.';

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
    .catch(() => {
      throw new AppError('bad_photo', '사진 파일이 아니에요.');
    });
  return saveFile(tx, 'image/jpeg', small, at);
}

export function fileRoutes(app: FastifyInstance) {
  app.get('/api/files/:id', async (req, reply) => {
    const { rows } = await app.db.query<{ mime: string; bytes: Buffer }>('select mime, bytes from file where id = $1', [idParam(req, NO_FILE)]);
    if (!rows[0]) throw new AppError('not_found', NO_FILE, 404);
    // A file never changes: a new photo is a new id.
    return reply
      .headers({ 'content-type': rows[0].mime, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' })
      .send(rows[0].bytes);
  });
}
