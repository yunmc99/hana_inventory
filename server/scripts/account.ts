// Creates the store's one account: npm run account -w server
// If the store already exists, sets a new password and signs every phone out.
import { createInterface } from 'node:readline/promises';
import { createStore } from '../src/auth/account';
import { hashPassword, MIN_PASSWORD } from '../src/auth/password';
import { config } from '../src/config';
import { connect } from '../src/db';
import { migrate } from '../src/migrate';

const db = connect(config().databaseUrl);
await migrate(db);
const io = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (name: string, question: string) => process.env[name] ?? (await io.question(`${question}: `)).trim();

const { rows } = await db.query('select name from store');
if (rows[0]) {
  const password = await ask('STORE_PASSWORD', `${rows[0].name}의 새 비밀번호 (8자 이상)`);
  if (password.length < MIN_PASSWORD) throw new Error('비밀번호는 8자 이상이어야 합니다.');
  await db.query('update store set password_hash = $1, failed = 0, locked_until = null', [await hashPassword(password)]);
  await db.query('delete from session');
  console.log('비밀번호를 바꿨습니다. 모든 휴대폰에서 다시 로그인하세요.');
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
