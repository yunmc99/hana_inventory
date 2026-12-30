import { execFile } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, test } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../deploy/google.sh', import.meta.url));
const PASSWORD = 'npg_s3cret';
const POOLED = `postgresql://owner:${PASSWORD}@ep-calm-sun-1a2b-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require`;
const DIRECT = POOLED.replace('-pooler', '');

/** Stands in for Google: writes down what it was asked, and remembers what was made. */
const GCLOUD = `#!/usr/bin/env bash
cd "$(dirname "$0")/.."
echo "$*" >> asked
all="$*"
made() { grep -qxF "$1" made 2>/dev/null; }
case "$*" in
  'config get-value project') echo mart ;;
  'projects describe mart --format=value(projectNumber)') echo 1234567 ;;
  'secrets versions access'*) s=\${all##*--secret=}; [[ -f secret-$s ]] && cat "secret-$s" ;;
  'secrets describe'*) [[ -f secret-$3 ]] ;;
  'secrets versions add'*) cat > "secret-$4" ;;
  'run services describe hana'*containers*) made 'run deploy' && echo registry/server:abc ;;
  'run services describe'*) made 'run deploy' ;;
  'scheduler jobs describe'*) made scheduler ;;
  'run deploy'*) echo 'run deploy' >> made ;;
  'scheduler jobs create'*) echo scheduler >> made ;;
  *describe*) exit 1 ;;
esac`;

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'hana-deploy-'));
  await mkdir(join(dir, 'bin'));
  await put('gcloud', GCLOUD);
  await put('psql', '#!/usr/bin/env bash\n[[ $* == *server_version_num* ]] && echo "${PG:-160010}" || echo 1');
  await put('curl', '#!/usr/bin/env bash');
  await put('docker', '#!/usr/bin/env bash\necho "docker $*" >> "$(dirname "$0")/../asked"');
});
afterEach(() => rm(dir, { recursive: true }));

async function put(name: string, text: string) {
  await writeFile(join(dir, 'bin', name), text);
  await chmod(join(dir, 'bin', name), 0o755);
}
/** Runs the script the way a person would, who types these lines. */
const run = (typed: string[], args: string[] = [], env: object = {}) =>
  new Promise<{ code: number; said: string }>((resolve) => {
    const child = execFile('bash', [SCRIPT, ...args], { env: { ...process.env, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, WAIT: '0', ...env } }, (error, out, err) =>
      resolve({ code: error ? Number(error.code) : 0, said: out + err }),
    );
    child.stdin!.end(typed.map((line) => `${line}\n`).join(''));
  });
const file = (name: string) => readFile(join(dir, name), 'utf8').catch(() => '');
const asked = async (start: string) => (await file('asked')).split('\n').filter((line) => line.startsWith(start));

test('처음에는 데이터베이스 주소와 시간대만 묻고, 서버와 매일 백업을 올린다', async () => {
  // People copy the whole command as well.
  const { code, said } = await run([`psql '${POOLED}'`, '1']);
  expect(code, said).toBe(0);
  expect(said).toContain('https://hana-1234567.us-east5.run.app');
  expect(await file('secret-hana-database-url')).toBe(DIRECT);
  expect(await file('asked')).not.toContain(PASSWORD);
  expect(said).not.toContain(PASSWORD);

  const [server] = await asked('run deploy hana');
  // Without these two a mistake could cost money.
  expect(server).toContain('--max-instances=1');
  expect(server).toContain('--cpu-throttling');
  expect(server).toContain('PUBLIC_URL=https://hana-1234567.us-east5.run.app,FILES_DIR=/files,TZ=America/New_York');
  expect((await asked('scheduler jobs create'))[0]).toContain('--time-zone=America/New_York');
});

test('다시 돌리면 아무것도 묻지 않고, 시간대는 그대로 둔다', async () => {
  await run([POOLED, 'America/Phoenix']);
  await rm(join(dir, 'asked'));
  const { code, said } = await run([]);
  expect(code, said).toBe(0);
  expect((await asked('run deploy hana'))[0]).not.toContain('TZ=');
  expect(await asked('scheduler jobs create')).toEqual([]);
  expect(await asked('secrets versions add')).toEqual([]);
});

test('Postgres 16이 아니거나 주소나 시간대가 틀리면 이유를 말하고 멈춘다', async () => {
  expect(await run([POOLED], [], { PG: '170004' })).toMatchObject({ code: 1, said: expect.stringContaining('Postgres 17입니다') });
  expect(await run(['ep-calm-sun.neon.tech'])).toMatchObject({ code: 1, said: expect.stringContaining('주소가 아닙니다') });
  expect(await asked('secrets versions add')).toEqual([]);
  expect(await run([POOLED, 'America/Nowhere'])).toMatchObject({ code: 1, said: expect.stringContaining('없는 시간대') });
  expect(await asked('run deploy')).toEqual([]);
});

test('이메일은 앱 비밀번호만 받고, 비밀번호는 명령에 안 나온다', async () => {
  await run([POOLED, '1']);
  expect(await run(['shop@gmail.example', 'MyOwnPassword1'], ['mail'])).toMatchObject({ code: 1, said: expect.stringContaining('앱 비밀번호가 아닙니다') });
  const { code, said } = await run(['shop@gmail.example', 'abcd efgh ijkl mnop'], ['mail']);
  expect(code, said).toBe(0);
  expect(await file('secret-hana-smtp-url')).toBe('smtps://shop%40gmail.example:abcdefghijklmnop@smtp.gmail.com');
  expect(await file('asked')).not.toContain('abcdefghijklmnop');
});

test('백업을 되살리면 새 데이터베이스를 쓴다', async () => {
  await run([POOLED, '1']);
  const { code, said } = await run([], ['restore', 'hana-2026-12-30-0340.dump']);
  expect(code, said).toBe(0);
  const [, name] = /restore -- \/private\/hana-2026-12-30-0340\.dump (hana_\w+)$/.exec((await asked('docker run')).at(-1)!)!;
  expect(await file('secret-hana-database-url')).toBe(DIRECT.replace('/neondb?', `/${name}?`));
});
