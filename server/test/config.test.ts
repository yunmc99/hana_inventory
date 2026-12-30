import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { config } from '../src/config';

beforeEach(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://localhost/hana');
  vi.stubEnv('PUBLIC_URL', 'http://localhost:8080/');
});
afterEach(() => vi.unstubAllEnvs());

test('매장 시간대가 없거나 틀리면 서버가 켜지지 않는다', () => {
  vi.stubEnv('TZ', 'America/Denver');
  expect(config()).toMatchObject({ timeZone: 'America/Denver', publicUrl: 'http://localhost:8080' });
  vi.stubEnv('TZ', '');
  expect(config).toThrow('Set TZ');
  vi.stubEnv('TZ', 'America/Denvr');
  expect(config).toThrow('America/Denvr is not a time zone');
});
