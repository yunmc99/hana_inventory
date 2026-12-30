import { X509Certificate } from 'node:crypto';
import pg from 'pg';
import { expect, test } from 'vitest';
import { secured } from '../src/db';

/** What the driver makes of an address. */
const read = (url: string) => new pg.Client(secured(url)) as unknown as { host: string; port: number; user: string; password: string; ssl: false | { ca: string; rejectUnauthorized?: boolean } };

test('Supabase 주소는 적힌 것이 없어도 암호로 잇고, 상대가 정말 Supabase인지 확인한다', () => {
  for (const extra of ['', '?sslmode=disable']) {
    const to = read(`postgresql://postgres.abcdef:p%40ss%26@aws-0-us-east-1.pooler.supabase.com:5432/postgres${extra}`);
    expect({ host: to.host, port: to.port, user: to.user, password: to.password }).toEqual({ host: 'aws-0-us-east-1.pooler.supabase.com', port: 5432, user: 'postgres.abcdef', password: 'p@ss&' });
    const { ca, rejectUnauthorized } = to.ssl as { ca: string; rejectUnauthorized?: boolean };
    expect(rejectUnauthorized).not.toBe(false);
    expect(new X509Certificate(ca).subject).toContain('CN=Supabase Root 2021 CA');
  }
});

test('다른 주소는 그대로 둔다', () => {
  expect(secured('postgres://hana:hana@localhost:5432/hana')).toBe('postgres://hana:hana@localhost:5432/hana');
  expect(read('postgres://hana:hana@supabase.com.example:5432/hana').ssl).toBe(false);
});
