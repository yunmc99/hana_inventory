import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { connect, secured } from './db';

const KEEP_DAYS = 14;
const ASIDE = /^before_\d{8}_\d{6}$/;
const NAME = /^hana-(\d{4}-\d{2}-\d{2})-\d{4}\.dump$/;

/** Runs one of PostgreSQL's own tools. The password goes through the environment, where a list of running programs does not show it. */
async function tool(name: 'pg_dump' | 'pg_restore' | 'psql', url: string, args: string[]) {
  const u = new URL(secured(url));
  const ssl = u.searchParams.get('sslmode');
  const root = u.searchParams.get('sslrootcert');
  const env = {
    ...process.env,
    PGHOST: u.hostname,
    PGPORT: u.port || '5432',
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
    ...(ssl && { PGSSLMODE: ssl }),
    ...(root && { PGSSLROOTCERT: root }),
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

/** Writes all of our tables to one file, named by day and time, and returns where it is. Supabase keeps its own ones next to them. */
export async function backup(url: string, dir: string, now: Date): Promise<string> {
  await refuseEmpty(url);
  await mkdir(dir, { recursive: true });
  const time = now.toTimeString().slice(0, 5).replace(':', '');
  const file = join(dir, `hana-${dayOf(now)}-${time}.dump`);
  const half = `${file}.part`;
  try {
    await tool('pg_dump', url, ['--format=custom', '--schema=public', '--no-owner', '--no-privileges', `--file=${half}`]);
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

/**
 * Puts a backup in the place of the tables in use. Those stay in the same database under the name that is returned, and
 * giving that name instead of a file takes them back. Not in a database of its own, because Supabase looks after only one.
 * Either all of it happens or nothing, even when it is stopped halfway, and a running server never sees a gap.
 */
export async function restore(url: string, from: string, now: Date): Promise<string> {
  const aside = `before_${dayOf(now)}_${now.toTimeString().slice(0, 8)}`.replace(/[-:]/g, '');
  const work = await mkdtemp(join(tmpdir(), 'hana-restore-'));
  const steps = join(work, 'steps.sql');
  try {
    if (ASIDE.test(from)) await writeFile(steps, `alter schema ${from} rename to public;`);
    else await tool('pg_restore', url, ['--no-owner', '--no-privileges', `--file=${steps}`, from]);
    await tool('psql', url, ['--no-psqlrc', '--quiet', '--set=ON_ERROR_STOP=1', '--single-transaction', `--command=alter schema public rename to ${aside}`, `--file=${steps}`]);
    return aside;
  } finally {
    await rm(work, { recursive: true });
  }
}
