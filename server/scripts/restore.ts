// Puts a backup into a new database: npm run restore -w server -- backups/hana-2026-12-29.dump hana_2
import { resolve } from 'node:path';
import { restore } from '../src/backup';
import { databaseUrl } from '../src/config';

const [file, name] = process.argv.slice(2);
if (!file || !name) throw new Error('npm run restore -w server -- <백업 파일> <새 데이터베이스 이름> 처럼 씁니다.');

// npm runs this inside server/, but the file name is meant from where the person typed it.
await restore(databaseUrl(), resolve(process.env.INIT_CWD ?? '.', file), name);
console.log(`${name}에 되살렸습니다. 쓰던 데이터베이스는 그대로 있습니다.`);
console.log(`이제 .env의 DB_NAME(또는 DATABASE_URL 끝의 이름)을 ${name}(으)로 바꾸고 서버를 다시 켜세요.`);
