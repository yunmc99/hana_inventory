import { execFile } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, test } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../deploy/google.sh', import.meta.url));
const PASSWORD = 'p@ss/한&#1%';
const POOLER = 'aws-0-us-east-2.pooler.supabase.com:5432/postgres';
/** What Supabase shows. It never has the password in it. */
const COPIED = `postgresql://postgres.abcdef:[YOUR-PASSWORD]@${POOLER}`;
const DATABASE = [COPIED, PASSWORD];
const KEPT = `postgresql://postgres.abcdef:p%40ss%2F%ED%95%9C%26%231%25@${POOLER}`;

/** Stands in for Google: writes down what it was asked, and remembers what was made. */
const GCLOUD = `#!/usr/bin/env bash
cd "$(dirname "$0")/.."
echo "$*" >> asked
[[ -z \$CLOUDSDK_CORE_PROJECT ]] || echo "\$CLOUDSDK_CORE_PROJECT" > used
all="$*"
made() { grep -qxF "$1" made 2>/dev/null; }
case "$*" in
  'config get-value project') echo "\${PROJECT_SET-mart}" ;;
  'projects list'*) printf '%b' "\$PROJECTS" ;;
  'projects describe mart --format=value(projectNumber)') echo 1234567 ;;
  'secrets versions access'*) s=\${all##*--secret=}; [[ -f secret-$s ]] && cat "secret-$s" ;;
  'secrets describe'*) [[ -f secret-$3 ]] ;;
  'secrets versions add'*) cat > "secret-$4" ;;
  'run services describe hana'*containers*) made 'run deploy' && echo registry/server:abc ;;
  'run services describe hana-reader'*status.url*) echo https://hana-reader-x1y2z3-ul.a.run.app ;;
  'run services describe'*) made 'run deploy' ;;
  'scheduler jobs describe'*) made scheduler ;;
  'run deploy hana-reader'*) m=\${all##*--max-instances=}; ((\${m%% *} <= \${MOST:-100})) || { echo 'Quota exceeded for total allowable CPU per project per region.' >&2; exit 1; } ;;
  'run deploy'*) echo 'run deploy' >> made ;;
  'scheduler jobs create'*) echo scheduler >> made ;;
  'billing projects describe'*) echo billingAccounts/0A-1B-2C ;;
  'billing budgets list'*) n=\${all##*displayName=}; made "budget \${n%% *}" && echo there || true ;;
  'billing budgets create'*) echo 'budget hana' >> made ;;
  'auth print-access-token') echo t0ken ;;
  'secrets versions list'*) printf '3\\n2\\n1\\n' ;;
  *describe*) exit 1 ;;
esac`;

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'hana-deploy-'));
  await mkdir(join(dir, 'bin'));
  await put('gcloud', GCLOUD);
  // Also makes sure that the connection is checked, and against a certificate that is there.
  await put('psql', '#!/usr/bin/env bash\n[[ $PGSSLMODE == verify-full && -s $PGSSLROOTCERT ]] || exit 2\n[[ $* == *server_version_num* ]] && echo "${PG:-170006}" || echo 1');
  // Notes what Google's budgets are asked, and answers the way the test wants.
  await put('curl', `#!/usr/bin/env bash
cd "$(dirname "$0")/.."
[[ $* == *billingbudgets* ]] || exit 0
echo "curl $*" >> asked
cat > cap
[[ -n $NO_CAP ]] && echo 'Google says why' && exit 22
echo 'budget hana-stop' >> made`);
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

test('처음에는 데이터베이스 주소와 비밀번호, 시간대만 묻고, 서버와 매일 백업을 올린다', async () => {
  // People copy the whole command as well.
  const { code, said } = await run([`psql '${COPIED}'`, PASSWORD, '1']);
  expect(code, said).toBe(0);
  expect(said).toContain('https://hana-1234567.us-east5.run.app');
  expect(await file('secret-hana-database-url')).toBe(KEPT);
  for (const secret of [PASSWORD, 'p%40ss']) {
    expect(await file('asked')).not.toContain(secret);
    expect(said).not.toContain(secret);
  }

  const [server] = await asked('run deploy hana ');
  // Without these two a mistake could cost money.
  expect(server).toContain('--max-instances=1');
  expect(server).toContain('--cpu-throttling');
  // Phones have to reach it. Google may forbid the other way, giving everybody a role, in the organization it makes for a new customer.
  expect(server).toContain('--no-invoker-iam-check');
  expect(server).not.toContain('allow-unauthenticated');
  expect(server).toContain('PUBLIC_URL=https://hana-1234567.us-east5.run.app,FILES_DIR=/files');
  expect(server).toContain(',TZ=America/New_York');
  expect((await asked('scheduler jobs create'))[0]).toContain('--time-zone=America/New_York');
});

test('invoice를 읽는 서버를 따로 두고, 우리 서버만 부를 수 있게 한다', async () => {
  const { code, said } = await run([...DATABASE, '1']);
  expect(code, said).toBe(0);
  const [reader] = await asked('run deploy hana-reader');
  // Each computer reads one page. Nobody else may call it, and it may see nothing of the shop.
  for (const part of ['--concurrency=1 ', '--max-instances=4 ', '--min-instances=0 ', '--cpu-throttling', '--no-allow-unauthenticated', 'hana-reader@mart.iam.gserviceaccount.com']) expect(reader).toContain(part);
  expect(reader).not.toMatch(/secret|DATABASE|volume/);
  const invokers = (await asked('run services add-iam-policy-binding')).map((line) => line.replace(/ --region=\S+/, ''));
  expect(invokers).toEqual(['run services add-iam-policy-binding hana-reader --member=serviceAccount:hana-server@mart.iam.gserviceaccount.com --role=roles/run.invoker --quiet']);
  expect((await asked('run deploy hana '))[0]).toContain('READER_URL=https://hana-reader-x1y2z3-ul.a.run.app,READERS=4');
  expect((await asked('')).filter((line) => line.includes('hana-reader@') && line.includes('add-iam'))).toEqual([]);
});

test('새 계정이라 컴퓨터를 적게만 빌려주면 그만큼만 쓴다', async () => {
  const { code, said } = await run([...DATABASE, '1'], [], { MOST: '2' });
  expect(code, said).toBe(0);
  expect((await asked('run deploy hana '))[0]).toContain('READERS=2');
  const none = await run([], [], { MOST: '0' });
  expect(none.code).toBe(1);
  expect(none.said).toContain('Quota exceeded');
  expect(await asked('run deploy hana ')).toHaveLength(1);
});

test('명령 창이 프로젝트를 모르면 하나뿐일 때는 그것을 쓰고, 여럿이면 무엇이 있는지 보여준다', async () => {
  const one = await run([...DATABASE, '1'], [], { PROJECT_SET: '', PROJECTS: 'mart\\n' });
  expect(one.code, one.said).toBe(0);
  expect(await file('used')).toBe('mart\n');
  for (const PROJECTS of ['mart\\nother\\n', '']) {
    const { code, said } = await run([], [], { PROJECT_SET: '(unset)', PROJECTS });
    expect(code).toBe(1);
    expect(said).toContain('gcloud config set project');
    if (PROJECTS) expect(said).toMatch(/mart\nother/);
  }
});

test('무료 한도를 넘기 전에 Google이 서버를 멈추게 하고, 1센트만 나가도 이메일이 오게 한다', async () => {
  const { code, said } = await run([...DATABASE, '1']);
  expect(code, said).toBe(0);
  const cap = JSON.parse(await file('cap'));
  // Google counts list prices here, with the free part in them. The free part of a month is so many seconds of processor and of memory.
  const [cpu, memory] = [0.000024, 0.0000025];
  // Whichever of the two servers uses it up.
  for (const server of [(await asked('run deploy hana '))[0]!, (await asked('run deploy hana-reader'))[0]!]) {
    const size = { cpu: Number(/--cpu=(\d+)/.exec(server)![1]), memory: Number(/--memory=(\d+)Gi/.exec(server)![1]) };
    const seconds = Number(cap.amount.specifiedAmount.units) / (size.cpu * cpu + size.memory * memory);
    expect(seconds * size.cpu).toBeLessThan(180_000);
    expect(seconds * size.memory).toBeLessThan(360_000);
  }
  // Google refuses a cap that is not exactly like this.
  expect(cap).toMatchObject({
    budgetFilter: { projects: ['projects/1234567'], services: ['services/152E-C115-5142'], calendarPeriod: 'MONTH', creditTypesTreatment: 'EXCLUDE_ALL_CREDITS' },
    thresholdRules: [0.5, 0.8, 1].map((thresholdPercent) => ({ thresholdPercent, spendBasis: 'CURRENT_SPEND' })),
    notificationsRule: { enableProjectLevelRecipients: true },
    spendCap: { inputState: 'CONFIGURED' },
  });
  expect((await asked('billing budgets create'))[0]).toContain('--threshold-rule=percent=0.01');
  // A list of running programs would show it.
  expect(await file('asked')).not.toContain('t0ken');

  await run([]);
  expect(await asked('curl')).toHaveLength(1);
  expect(await asked('billing budgets create')).toHaveLength(1);
});

test('멈춤 장치를 못 만들면 그렇다고 말하고, 다시 돌리면 또 해 본다', async () => {
  const { code, said } = await run([...DATABASE, '1'], [], { NO_CAP: '1' });
  expect(code, said).toBe(0);
  expect(said).toContain('Google says why');
  expect(said).toContain('멈춤 장치를 만들지 못했습니다');
  expect((await run([])).said).not.toContain('만들지 못했습니다');
  expect(await asked('curl')).toHaveLength(2);
});

test('다시 돌리면 아무것도 묻지 않고, 시간대는 그대로 둔다', async () => {
  await run([...DATABASE, 'America/Phoenix']);
  await rm(join(dir, 'asked'));
  const { code, said } = await run([]);
  expect(code, said).toBe(0);
  expect((await asked('run deploy hana '))[0]).not.toContain('TZ=');
  expect(await asked('scheduler jobs create')).toEqual([]);
  expect(await asked('secrets versions add')).toEqual([]);
});

test('주소나 시간대가 틀리면 이유를 말하고 멈춘다', async () => {
  expect(await run(['aws-0-us-east-2.pooler.supabase.com'])).toMatchObject({ code: 1, said: expect.stringContaining('주소가 아닙니다') });
  // Google cannot reach the address that Supabase shows first.
  expect(await run(['postgresql://postgres:[YOUR-PASSWORD]@db.abcdef.supabase.co:5432/postgres'])).toMatchObject({ code: 1, said: expect.stringContaining('Session pooler') });
  expect(await run(DATABASE, [], { PG: '150008' })).toMatchObject({ code: 1, said: expect.stringContaining('Postgres 15입니다') });
  expect(await asked('secrets versions add')).toEqual([]);
  expect(await run([...DATABASE, 'America/Nowhere'])).toMatchObject({ code: 1, said: expect.stringContaining('없는 시간대') });
  expect(await asked('run deploy')).toEqual([]);
});

test('다른 pooler의 주소나 비밀번호를 이미 넣은 주소도 맞게 고쳐 쓴다', async () => {
  const { code, said } = await run([KEPT.replace(':5432', ':6543') + '?pgbouncer=true', '1']);
  expect(code, said).toBe(0);
  expect(await file('secret-hana-database-url')).toBe(KEPT);
});

test('이메일은 앱 비밀번호만 받고, 비밀번호는 명령에 안 나온다', async () => {
  await run([...DATABASE, '1']);
  expect(await run(['shop@gmail.example', 'MyOwnPassword1'], ['mail'])).toMatchObject({ code: 1, said: expect.stringContaining('앱 비밀번호가 아닙니다') });
  const { code, said } = await run(['shop@gmail.example', 'abcd efgh ijkl mnop'], ['mail']);
  expect(code, said).toBe(0);
  expect(await file('secret-hana-smtp-url')).toBe('smtps://shop%40gmail.example:abcdefghijklmnop@smtp.gmail.com');
  expect(await file('asked')).not.toContain('abcdefghijklmnop');
  // Google keeps six values for free. Changing the password over and over must not cost anything.
  expect((await asked('secrets versions destroy')).filter((line) => line.includes('smtp')).map((line) => line.split(' ')[3])).toEqual(['2', '1']);
});

test('백업을 되살리면 서버를 다시 켜고, 되돌리는 명령을 알려 준다', async () => {
  await run([...DATABASE, '1']);
  const { code, said } = await run([], ['restore', 'hana-2026-12-30-0340.dump']);
  expect(code, said).toBe(0);
  expect((await asked('docker run')).at(-1)).toMatch(/restore -- \/private\/hana-2026-12-30-0340\.dump$/);
  // A setting that is new each time, because Google does not start a server anew when nothing changed.
  expect((await asked('run services update')).at(-1)).toMatch(/--update-env-vars=RESTORED=\d{8}_\d{6}/);

  const back = await run([], ['restore', 'before_20261230_154500']);
  expect(back.code, back.said).toBe(0);
  expect((await asked('docker run')).at(-1)).toMatch(/restore -- before_20261230_154500$/);
  expect(await asked('storage cp')).toHaveLength(1);
});
