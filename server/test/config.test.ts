import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { config } from '../src/config';

beforeEach(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://localhost/hana');
  vi.stubEnv('PUBLIC_URL', 'http://localhost:8080/');
});
afterEach(() => vi.unstubAllEnvs());

test('매장 시간대가 없거나 틀리면 서버가 켜지지 않는다', () => {
  vi.stubEnv('TZ', 'America/Denver');
  expect(config()).toMatchObject({ timeZone: 'America/Denver', publicUrl: 'http://localhost:8080', onlyWhileAsked: false, filesDir: undefined });
  vi.stubEnv('TZ', '');
  expect(config).toThrow('Set TZ');
  vi.stubEnv('TZ', 'America/Denvr');
  expect(config).toThrow('America/Denvr is not a time zone');
});

test('Cloud Run에서는 읽는 동안 깨어 있고, 사진은 정한 폴더에 둔다', () => {
  vi.stubEnv('TZ', 'America/Denver');
  vi.stubEnv('K_SERVICE', 'hana');
  vi.stubEnv('FILES_DIR', '/files');
  expect(config()).toMatchObject({ onlyWhileAsked: true, filesDir: '/files', readerUrl: undefined });
  vi.stubEnv('READER_URL', 'https://reader.example');
  vi.stubEnv('READERS', '4');
  expect(config()).toMatchObject({ readerUrl: 'https://reader.example', readers: 4 });
});
