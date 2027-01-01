import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { PageRead } from '../src/invoices/ocr/read';
import { ReadError } from '../src/invoices/ocr/pool';
import { remoteReader } from '../src/invoices/ocr/remote';
import { readingService } from '../src/invoices/ocr/service';

/** A page whose only word says what was asked. */
const said = (t: string): PageRead => ({ words: [{ t, x: 1.5, y: 2, w: 3, h: 4, tilt: 0.01, sure: 0.9 }], width: 1600, height: 2000, image: Buffer.from([0xff, 0xd8, 0, 1, 2]) });

let service: FastifyInstance;
let url: string;
let asked: string[];
/** What goes wrong before the next answers: a status Google would give, or an error of the reading itself. */
let trouble: (number | Error)[];
let tokens: (string | undefined)[];
let most: number;
beforeEach(async () => {
  [asked, trouble, tokens, most] = [[], [], [], 0];
  let now = 0;
  const read = async (what: string) => {
    asked.push(what);
    most = Math.max(most, ++now);
    await new Promise((resolve) => setTimeout(resolve, 20));
    now--;
    const wrong = trouble.shift();
    if (wrong) throw wrong;
    return said(what);
  };
  service = readingService({ photo: (photo) => read(`photo ${photo}`), pdfPage: (pdf, page) => read(`pdf ${pdf} ${page}`) });
  service.addHook('onRequest', async (req, reply) => {
    tokens.push(req.headers.authorization);
    if (typeof trouble[0] === 'number') return reply.code(trouble.shift() as number).send('<html>Google says no</html>');
  });
  url = await service.listen({ port: 0, host: '127.0.0.1' });
});
afterEach(() => service.close());

const far = (more: Partial<Parameters<typeof remoteReader>[0]> = {}) => remoteReader({ url, atOnce: 3, token: async () => 'who-i-am', pause: 1, ...more });

test('사진과 PDF를 읽는 서버로 보내면 읽은 것이 그대로 돌아온다. 누가 묻는지도 같이 보낸다', async () => {
  const reader = far();
  const page = await reader.photo(Buffer.from('a'));
  expect(page).toEqual(said('photo a'));
  expect(Buffer.isBuffer(page.image)).toBe(true);
  expect(await reader.pdfPage(Buffer.from('b'), 7)).toEqual(said('pdf b 7'));
  expect(tokens).toEqual(['Bearer who-i-am', 'Bearer who-i-am']);
});

test('정한 수만큼만 한꺼번에 읽고, 나머지는 기다렸다가 읽는다', async () => {
  const reader = far();
  const pages = await Promise.all([1, 2, 3, 4, 5, 6, 7].map((n) => reader.pdfPage(Buffer.from('b'), n)));
  expect(pages.map((p) => p.words[0]!.t)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `pdf b ${n}`));
  expect(most).toBe(3);
});

test('읽는 서버가 잠깐 답을 못 하면 다시 묻는다. 계속 못 하면 ReadError', async () => {
  trouble = [429, 503];
  expect(await far().photo(Buffer.from('a'))).toEqual(said('photo a'));
  trouble = [500, 500, 500, 500, 500];
  await expect(far().photo(Buffer.from('a'))).rejects.toThrow(ReadError);
  await expect(far({ url: 'http://127.0.0.1:9' }).photo(Buffer.from('a'))).rejects.toThrow(ReadError);
});

test('읽을 수 없는 사진은 다시 묻지 않고 바로 ReadError', async () => {
  trouble = [new Error('Input buffer contains unsupported image format')];
  await expect(far().photo(Buffer.from('a'))).rejects.toThrow(/unsupported image format/);
  expect(asked).toHaveLength(1);
});

test('너무 오래 걸리거나 서버가 꺼지면 기다리지 않는다', async () => {
  await expect(far({ timeout: 5 }).photo(Buffer.from('a'))).rejects.toThrow(ReadError);
  const reader = far({ atOnce: 1 });
  const open = [reader.photo(Buffer.from('a')), reader.photo(Buffer.from('b'))].map((p) => p.catch((error) => error));
  await reader.close();
  for (const error of await Promise.all(open)) expect(error).toBeInstanceOf(ReadError);
});
