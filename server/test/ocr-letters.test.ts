import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test } from 'vitest';
import { lettersIn } from '../src/invoices/ocr/letters';

test('모델 파일 안에 적힌 글자표를 그대로 꺼낸다', () => {
  const letters = lettersIn(readFileSync(createRequire(import.meta.url).resolve('@deepailab/ocr-recognizer/PP-OCRv6_rec_small.onnx')));
  // The model answers with 18,710 numbers: one for each letter, one for nothing and one for a space.
  expect(letters).toHaveLength(18_708);
  for (const letter of ['0', '9', 'A', 'z', '$', '.', '/', '#', '€']) expect(letters).toContain(letter);
  expect(new Set(letters).size).toBe(letters.length);
});

test('글자표가 없는 파일이면 바로 말한다', () => {
  expect(() => lettersIn(Buffer.from([8, 10]))).toThrow('no letters');
});
