// Puts a backup in the place of the tables in use: npm run restore -w server -- backups/hana-2026-12-29-0900.dump
// With a name such as before_20261230_154500 it takes back what was there before.
import { resolve } from 'node:path';
import { restore } from '../src/backup';
import { databaseUrl } from '../src/config';

const [from] = process.argv.slice(2);
if (!from) throw new Error('npm run restore -w server -- <백업 파일> 처럼 씁니다.');

// npm runs this inside server/, but the file name is meant from where the person typed it.
const aside = await restore(databaseUrl(), from.startsWith('before_') ? from : resolve(process.env.INIT_CWD ?? '.', from), new Date());
console.log(`되살렸습니다. 쓰던 것은 ${aside}(이)라는 이름으로 남아 있습니다.`);
console.log(`되돌리려면 백업 파일 자리에 ${aside}을(를) 적어 같은 명령을 돌리세요.`);
