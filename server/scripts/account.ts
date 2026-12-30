// Creates the store's one account: npm run account -w server
// If the store already exists, shows the login email, sets a new one if asked, sets a new password and signs every phone out.
import { createInterface } from 'node:readline/promises';
import { changeStore, createStore } from '../src/auth/account';
import { databaseUrl } from '../src/config';
import { connect } from '../src/db';
import { migrate } from '../src/migrate';

const db = connect(databaseUrl());
await migrate(db);
const io = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (name: string, question: string) => process.env[name] ?? (await io.question(`${question}: `)).trim();

const { rows } = await db.query('select name, email from store');
if (rows[0]) {
  console.log(`${rows[0].name}의 로그인 이메일은 ${rows[0].email}입니다.`);
  await changeStore(db, {
    email: await ask('STORE_EMAIL', '새 이메일 (그대로 두려면 Enter)'),
    password: await ask('STORE_PASSWORD', '새 비밀번호 (8자 이상)'),
  });
  console.log('바꿨습니다. 모든 휴대폰에서 다시 로그인하세요.');
} else {
  await createStore(db, {
    name: await ask('STORE_NAME', '매장 이름'),
    email: await ask('STORE_EMAIL', '매장 이메일'),
    password: await ask('STORE_PASSWORD', '비밀번호 (8자 이상)'),
  });
  console.log('매장 계정을 만들었습니다.');
}
io.close();
await db.end();
