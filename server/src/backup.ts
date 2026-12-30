import { execFile } from 'node:child_process';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { connect } from './db';

const KEEP_DAYS = 14;
const NAME = /^hana-(\d{4}-\d{2}-\d{2})-\d{4}\.dump$/;

/** Runs one of PostgreSQL's own tools. The password goes through the environment, where a list of running programs does not show it. */
async function tool(name: 'pg_dump' | 'pg_restore', url: string, args: string[]) {
  const u = new URL(url);
  const ssl = u.searchParams.get('sslmode');
  const env = {
    ...process.env,
    PGHOST: u.hostname,
    PGPORT: u.port || '5432',
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
    ...(ssl && { PGSSLMODE: ssl }),
  };
  await promisify(execFile)(name, args, { env });
}

/** The day on the server's own clock, as in 2026-12-29. */
const dayOf = (at: Date) => at.toLocaleDateString('sv-SE');

/** An empty database is what is there after the real one was lost. Its backup must not push out a good one. */
async function refuseEmpty(url: string) {
  const db = connect(url);
  const { rowCount } = await db.query('select 1 from product limit 1').finally(() => db.end());
  if (!rowCount) throw new Error('상품이 하나도 없어서 백업하지 않았습니다.');
}

/** Writes the whole database to one file, named by day and time, and returns where it is. */
export async function backup(url: string, dir: string, now: Date): Promise<string> {
  await refuseEmpty(url);
  await mkdir(dir, { recursive: true });
  const time = now.toTimeString().slice(0, 5).replace(':', '');
  const file = join(dir, `hana-${dayOf(now)}-${time}.dump`);
  const half = `${file}.part`;
  try {
    await tool('pg_dump', url, ['--format=custom', '--no-owner', '--no-privileges', `--file=${half}`]);
    await rename(half, file);
  } finally {
    await rm(half, { force: true });
  }
  return file;
}

/** Deletes backups older than two weeks and all but the first and the last of each day, and nothing else in the folder. */
export async function removeOld(dir: string, now: Date): Promise<string[]> {
  const oldest = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - KEEP_DAYS));
  const names = (await readdir(dir)).sort();
  const day = (name?: string) => NAME.exec(name ?? '')?.[1];
  const all = names.filter(day);
  const old = all.filter((name, i) => day(name)! < oldest || (day(all[i - 1]) === day(name) && day(all[i + 1]) === day(name)));
  for (const name of old) await rm(join(dir, name));
  return old;
}

/** Puts a backup into a new database on the same server. The database in use now is never touched. */
export async function restore(url: string, file: string, name: string): Promise<void> {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error('새 데이터베이스 이름은 영어 소문자, 숫자, 밑줄로 적습니다.');
  const db = connect(url);
  try {
    await db.query(`create database ${name}`).catch((error: Error & { code?: string }) => {
      if (error.code === '42P04') throw new Error(`${name} 데이터베이스가 이미 있습니다. 다른 이름을 적으세요.`);
      throw error;
    });
    try {
      const target = new URL(url);
      target.pathname = `/${name}`;
      await tool('pg_restore', target.href, ['--no-owner', '--no-privileges', '--exit-on-error', '--single-transaction', `--dbname=${name}`, file]);
    } catch (error) {
      await db.query(`drop database ${name}`);
      throw error;
    }
  } finally {
    await db.end();
  }
}
