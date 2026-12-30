import { addFirstCategories } from '../categories/routes';
import { type Db, inTx } from '../db';
import { AppError } from '../errors';
import { hashPassword, MIN_PASSWORD } from './password';

export const cleanEmail = (email: string) => email.trim().toLowerCase();

/** The store has one account, shared by every phone. */
export async function createStore(db: Db, store: { name: string; email: string; password: string }) {
  if (store.password.length < MIN_PASSWORD) throw new AppError('bad_input', '새 비밀번호는 8자 이상이어야 해요.');
  const password = await hashPassword(store.password);
  await inTx(db, async (tx) => {
    await tx.query('insert into store (name, email, password_hash, greeting, closing) values ($1, $2, $3, $4, $5)', [
      store.name,
      cleanEmail(store.email),
      password,
      `안녕하세요, ${store.name}입니다.\n아래 상품 발주 부탁드립니다.`,
      '배송 날짜를 답장으로 알려 주세요.\n감사합니다.',
    ]);
    await addFirstCategories(tx);
  });
}
