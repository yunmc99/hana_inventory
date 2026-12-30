import type { StoreSettings } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { inTx, type Tx } from '../db';
import { AppError } from '../errors';
import { requestId, write } from '../once';
import { cleanEmail, Email } from './account';
import { checkPassword, hashPassword, MIN_PASSWORD } from './password';
import { deadPage, donePage, formPage } from './reset.html';
import { newToken, openSession, tokenHash } from './session';

const TRIES = 5;
const LOCK_MINUTES = 10;
const LINK_MINUTES = 30;
const LOCKED = new AppError('locked', '5번 틀려서 잠겼어요. 10분 뒤에 다시 해 주세요.', 423);
const TOO_SHORT = '새 비밀번호는 8자 이상이어야 해요.';

interface Store {
  name: string;
  email: string;
  password_hash: string;
  failed: number;
  locked_until: Date | null;
  greeting: string;
  closing: string;
}

async function lockStore(tx: Tx): Promise<Store> {
  const { rows } = await tx.query<Store>('select * from store for update');
  if (!rows[0]) throw new AppError('no_store', '매장 계정을 먼저 만들어야 해요.', 409);
  return rows[0];
}

const later = (now: Date, minutes: number) => new Date(now.getTime() + minutes * 60_000);

export function authRoutes(app: FastifyInstance) {
  const Login = z.object({ email: z.string(), password: z.string() });

  // Not a `write`: the answer holds the token, which must not be stored, and a wrong password has to be counted.
  app.post('/api/login', { config: { open: true } }, async (req) => {
    requestId(req);
    const { email, password } = Login.parse(req.body);
    const out = await inTx(app.db, async (tx) => {
      const now = app.now();
      const store = await lockStore(tx);
      if (store.locked_until && store.locked_until > now) return LOCKED;
      const right = await checkPassword(password, store.password_hash);
      if (right && cleanEmail(email) === store.email) {
        await tx.query('update store set failed = 0, locked_until = null');
        return openSession(tx, now);
      }
      const failed = (store.locked_until ? 0 : store.failed) + 1;
      await tx.query('update store set failed = $1, locked_until = $2', [failed, failed >= TRIES ? later(now, LOCK_MINUTES) : null]);
      if (failed >= TRIES) return LOCKED;
      return new AppError('wrong', `이메일이나 비밀번호가 달라요. ${TRIES - failed}번 더 틀리면 10분 동안 잠겨요.`, 401);
    });
    if (out instanceof AppError) throw out;
    return { token: out };
  });

  write(app, 'POST', '/api/logout', z.unknown(), async (tx, _input, req) => {
    await tx.query('delete from session where token_hash = $1', [req.session]);
  });

  const Change = z.object({ now: z.string(), next: z.string().min(MIN_PASSWORD, TOO_SHORT) });
  write(app, 'POST', '/api/password', Change, async (tx, input, req) => {
    const store = await lockStore(tx);
    if (!(await checkPassword(input.now, store.password_hash))) throw new AppError('wrong', '지금 비밀번호가 달라요.');
    await tx.query('update store set password_hash = $1', [await hashPassword(input.next)]);
    await tx.query('delete from session where token_hash <> $1', [req.session]);
    await tx.query('delete from reset_token');
  });

  const Forgot = z.object({ email: z.string() });

  // Not a `write`: a mail server can take seconds to answer, and nobody else may wait for it meanwhile.
  app.post('/api/password/forgot', { config: { open: true } }, async (req) => {
    requestId(req);
    const { email } = Forgot.parse(req.body);
    const made = await inTx(app.db, async (tx) => {
      const now = app.now();
      const store = await lockStore(tx);
      if (cleanEmail(email) !== store.email) return null;
      const justSent = await tx.query('select 1 from reset_token where used_at is null and expires_at > $1', [later(now, LINK_MINUTES - 1)]);
      if (justSent.rowCount) return null;
      const token = newToken();
      await tx.query('insert into reset_token (token_hash, expires_at) values ($1, $2)', [tokenHash(token), later(now, LINK_MINUTES)]);
      return { token, to: store.email };
    });
    if (!made) return { ok: true };
    const mail = {
      to: made.to,
      replyTo: made.to,
      fromName: '하나마트 재고',
      subject: '비밀번호 새로 만들기',
      text: `아래 링크를 누르면 새 비밀번호를 만들 수 있어요. 30분 동안 한 번만 돼요.\n\n${app.publicUrl}/reset?token=${made.token}\n\n직접 누른 것이 아니면 이 메일은 무시해 주세요. 비밀번호는 그대로예요.`,
    };
    await app.mailer.send(mail).catch(async (e) => {
      app.log.error(e);
      await app.db.query('delete from reset_token where token_hash = $1', [tokenHash(made.token)]);
      throw new AppError('mail', '이메일을 못 보냈어요. 잠시 뒤에 다시 해 주세요.', 502);
    });
    return { ok: true };
  });

  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) =>
    done(null, Object.fromEntries(new URLSearchParams(body as string))),
  );
  const html = { 'content-type': 'text/html; charset=utf-8', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' };

  app.get<{ Querystring: { token?: string } }>('/reset', async (req, reply) => reply.headers(html).send(formPage(req.query.token ?? '')));

  const Reset = z.object({ token: z.string(), password: z.string(), again: z.string() });
  app.post('/reset', async (req, reply) => {
    reply.headers(html);
    const { token, password, again } = Reset.parse(req.body);
    if (password.length < MIN_PASSWORD) return reply.code(400).send(formPage(token, TOO_SHORT));
    if (password !== again) return reply.code(400).send(formPage(token, '새 비밀번호 두 개가 서로 달라요.'));
    const done = await inTx(app.db, async (tx) => {
      const now = app.now();
      const used = await tx.query('update reset_token set used_at = $2 where token_hash = $1 and used_at is null and expires_at > $2', [
        tokenHash(token),
        now,
      ]);
      if (!used.rowCount) return false;
      await tx.query('update store set password_hash = $1, failed = 0, locked_until = null', [await hashPassword(password)]);
      await tx.query('delete from session');
      await tx.query('delete from reset_token');
      return true;
    });
    return done ? donePage() : reply.code(400).send(deadPage());
  });

  app.get('/api/settings', async (): Promise<StoreSettings> => {
    const { rows } = await app.db.query<StoreSettings>('select name, email, greeting, closing from store');
    return rows[0]!;
  });

  const Settings = z.object({
    name: z.string().trim().min(1, '매장 이름을 적어 주세요.'),
    email: Email,
    greeting: z.string().trim(),
    closing: z.string().trim(),
    /** Only looked at when the login email changes. */
    password: z.string().optional(),
  });
  write(app, 'PUT', '/api/settings', Settings, async (tx, s) => {
    const store = await lockStore(tx);
    if (s.email !== store.email) {
      // Whoever finds a phone must not be able to take the account with it: reset links go to this address.
      if (!s.password) throw new AppError('need_password', '로그인 이메일을 바꾸려면 지금 비밀번호를 적어 주세요.');
      if (!(await checkPassword(s.password, store.password_hash))) throw new AppError('wrong', '지금 비밀번호가 달라요.');
      await tx.query('delete from reset_token');
    }
    await tx.query('update store set name = $1, email = $2, greeting = $3, closing = $4', [s.name, s.email, s.greeting, s.closing]);
  });
}
