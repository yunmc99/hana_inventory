import { addFirstCategories } from '../categories/routes';
import { z } from 'zod';
import { type Db, inTx } from '../db';
import { AppError } from '../errors';
import { hashPassword, MIN_PASSWORD } from './password';

export const cleanEmail = (email: string) => email.trim().toLowerCase();
export const Email = z.string().transform(cleanEmail).pipe(z.email('이메일 주소를 다시 봐 주세요.'));

function readEmail(text: string): string {
  const email = Email.safeParse(text);
  if (!email.success) throw new AppError('bad_input', email.error.issues[0]!.message);
  return email.data;
}

function newPassword(text: string) {
  if (text.length < MIN_PASSWORD) throw new AppError('bad_input', '새 비밀번호는 8자 이상이어야 해요.');
  return hashPassword(text);
}

/** The store has one account, shared by every phone. */
export async function createStore(db: Db, store: { name: string; email: string; password: string }) {
  const email = readEmail(store.email);
  const password = await newPassword(store.password);
  await inTx(db, async (tx) => {
    await tx.query('insert into store (name, email, password_hash, greeting, closing) values ($1, $2, $3, $4, $5)', [
      store.name,
      email,
      password,
      `안녕하세요, ${store.name}입니다.\n아래 상품 발주 부탁드립니다.`,
      '배송 날짜를 답장으로 알려 주세요.\n감사합니다.',
    ]);
    await addFirstCategories(tx);
  });
}

/**
 * For the person who runs the server, when nobody can sign in any more: sets a new password, and a new
 * login email unless it is left empty. Every phone is signed out and links sent earlier stop working.
 */
export async function changeStore(db: Db, { email, password }: { email: string; password: string }) {
  const next = email.trim() ? readEmail(email) : null;
  const hash = await newPassword(password);
  await inTx(db, async (tx) => {
    await tx.query('update store set email = coalesce($1, email), password_hash = $2, failed = 0, locked_until = null', [next, hash]);
    await tx.query('delete from session');
    await tx.query('delete from reset_token');
  });
}
