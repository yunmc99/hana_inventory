import { artOf, MAX_COUNT, orderMail, type OrderMailInput, type OrderNote, type OrderPreview, type OrderResult, type OrderUnit, orderWords, rankOffers, unitCost } from '@hana/core';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { TODAY } from '../dashboard/queries';
import { dayIn } from '../day';
import { type Db, inTx, type Tx } from '../db';
import { AppError } from '../errors';
import { MAIL_NOT_SET, MaybeSent } from '../mail';
import { requestId, write } from '../once';
import { idParam } from '../params';
import { supplierItems } from '../products/queries';
import { lockProduct } from '../products/routes';
import { refreshSearch } from '../products/search';
import { dropOrdered, lockCart } from './cart';

const Qty = { qty: z.int().min(1).max(MAX_COUNT), unit: z.enum(['box', 'each']) };
const Order = z.discriminatedUnion('via', [
  z.strictObject({
    via: z.enum(['email', 'copy']),
    supplierId: z.uuid(),
    greeting: z.string().max(1000).optional(),
    closing: z.string().max(1000).optional(),
    /** What the person saw before pressing the button. */
    lines: z.array(z.strictObject({ supplierItemId: z.uuid(), ...Qty })).optional(),
  }),
  z.strictObject({ via: z.literal('phone'), supplierId: z.uuid(), lines: z.array(z.strictObject({ productId: z.uuid(), ...Qty })).min(1) }),
]);

/** Sending this long means the server stopped in between. Nobody knows whether the email went out. */
const STUCK = `(state = 'sending' and created_at < $1::timestamptz - interval '2 minutes')`;
/** The state as people see it. Needs now as $1. */
export const STATE = `case when ${STUCK} then 'unsure' else state end`;

interface Supplier {
  id: string;
  name: string;
  email: string | null;
  email_lang: 'ko' | 'en';
}

interface Line {
  supplierItemId: string;
  code: string | null;
  name: string;
  nameEn: string | null;
  size: string;
  perBox: number | null;
  productId: string;
  qty: number;
  unit: OrderUnit;
}

const LINE = `i.id as "supplierItemId", i.code, i.name, i.name_en as "nameEn", i.size, coalesce(i.per_box, p.per_box) as "perBox", p.id as "productId"`;
const NOTHING = '이 거래처에 담은 상품이 없어요.';

async function draftOf(db: Db | Tx, supplierId: string): Promise<Line[]> {
  const { rows } = await db.query<Line>(
    `select ${LINE}, l.qty, l.unit from cart_line l join supplier_item i on i.id = l.supplier_item_id join product p on p.id = i.product_id
     where i.supplier_id = $1 and l.qty > 0 and p.status = 'active' order by p.name collate "ko-x-icu", i.id`,
    [supplierId],
  );
  return rows;
}

async function findSupplier(db: Db | Tx, id: string, lock = ''): Promise<Supplier> {
  const { rows } = await db.query<Supplier & { status: string }>(`select id, name, email, email_lang, status from supplier where id = $1 ${lock}`, [id]);
  if (!rows[0]) throw new AppError('not_found', '없는 거래처예요.', 404);
  if (rows[0].status === 'stopped') throw new AppError('stopped', '거래를 중지한 거래처예요.', 409);
  return rows[0];
}

async function mailFor(db: Db | Tx, supplier: Supplier, lines: Line[], date: string) {
  const { rows } = await db.query<{ name: string; greeting: string; closing: string }>('select name, greeting, closing from store');
  const { name: shop, greeting, closing } = rows[0]!;
  const lang = supplier.email_lang;
  const printed = lines.map(({ supplierItemId, code, name, nameEn, size, qty, unit }) => ({ supplierItemId, code, name: (lang === 'en' && nameEn) || name, size, qty, unit }));
  return { shop, lang, date, ...orderWords({ shop, greeting, closing, lang }), lines: printed } satisfies OrderMailInput;
}

/** The company's own item for a product. One it never sold here before gets a new one, without a code or a price. */
async function itemFor(tx: Tx, supplierId: string, productId: string): Promise<string> {
  await lockProduct(tx, productId);
  const known = rankOffers((await supplierItems(tx, [productId])).get(productId) ?? []).find((o) => o.item.supplierId === supplierId);
  if (known) return known.item.id;
  const { rows } = await tx.query<{ id: string }>(
    'insert into supplier_item (supplier_id, name, size, per_box, product_id) select $1, name, size, per_box, id from product where id = $2 returning id',
    [supplierId, productId],
  );
  await refreshSearch(tx, productId);
  return rows[0]!.id;
}

const sameLines = (a: { supplierItemId: string; qty: number; unit: string }[], b: typeof a) => {
  const key = (lines: typeof a) => lines.map((l) => `${l.supplierItemId} ${l.qty} ${l.unit}`).sort().join();
  return key(a) === key(b);
};

async function createOrder(tx: Tx, order: z.output<typeof Order>, now: Date, timeZone: string): Promise<string> {
  await lockCart(tx);
  const supplier = await findSupplier(tx, order.supplierId, 'for update');
  const open = await tx.query<{ state: string }>(`select ${STATE} as state from purchase_order where supplier_id = $2 and state in ('sending', 'unsure')`, [now, supplier.id]);
  if (open.rows.some((o) => o.state === 'sending')) throw new AppError('sending', '다른 휴대폰에서 지금 보내고 있어요.', 409);
  if (order.via !== 'phone' && open.rowCount) throw new AppError('unsure', '지난번 발주가 갔는지 먼저 확인해 주세요.', 409);
  if (order.via === 'email' && !supplier.email) throw new AppError('no_email', '이메일이 없는 거래처예요.');

  let lines: Line[];
  let mail = { subject: '', text: '' };
  if (order.via === 'phone') {
    lines = [];
    for (const { productId, qty, unit } of order.lines) {
      const { rows } = await tx.query<Line>(`select ${LINE}, $2::int as qty, $3 as unit from supplier_item i join product p on p.id = i.product_id where i.id = $1`, [
        await itemFor(tx, supplier.id, productId),
        qty,
        unit,
      ]);
      lines.push(rows[0]!);
    }
  } else {
    lines = await draftOf(tx, supplier.id);
    if (order.lines && !sameLines(order.lines, lines)) throw new AppError('changed', '그 사이 담은 상품이 바뀌었어요. 다시 확인해 주세요.', 409);
    if (!lines.length) throw new AppError('empty', NOTHING, 409);
    const { greeting, closing, ...rest } = await mailFor(tx, supplier, lines, dayIn(timeZone, now));
    mail = orderMail({ ...rest, greeting: order.greeting ?? greeting, closing: order.closing ?? closing });
    // This order takes the place of one that did not go out.
    await tx.query(`delete from purchase_order where supplier_id = $1 and state = 'failed'`, [supplier.id]);
  }

  const { rows } = await tx.query<{ id: string }>(
    `insert into purchase_order (supplier_id, state, via, mail_to, subject, body, created_at) values ($1, 'sending', $2, $3, $4, $5, $6) returning id`,
    [supplier.id, order.via, order.via === 'email' ? supplier.email : null, mail.subject, mail.text, now],
  );
  const orderId = rows[0]!.id;
  const items = new Map([...(await supplierItems(tx, lines.map((l) => l.productId))).values()].flat().map((i) => [i.id, i]));
  for (const [sort, l] of lines.entries()) {
    const cost = unitCost({ ...items.get(l.supplierItemId)!, perBox: l.perBox }, l.unit);
    await tx.query(
      `insert into order_line (order_id, sort, supplier_item_id, code, name, size, qty, unit, per_box, est_price) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [orderId, sort, l.supplierItemId, l.code, l.name, l.size, l.qty, l.unit, l.perBox, cost],
    );
  }
  if (order.via !== 'email') await markSent(tx, orderId, null, now);
  return orderId;
}

/** From here on the goods are on their way, so they leave the draft. Needs `lockCart`, or a pick made at the same moment stays in it. */
async function markSent(tx: Tx, orderId: string, mailId: string | null, at: Date) {
  await tx.query(`update purchase_order set state = 'sent', sent_at = $2, mail_id = $3, error = null where id = $1`, [orderId, at, mailId]);
  await dropOrdered(tx, orderId);
}

async function lockUnsent(tx: Tx, id: string, now: Date): Promise<{ state: string; created_at: Date }> {
  await lockCart(tx);
  const { rows } = await tx.query<{ state: string; created_at: Date }>(`select ${STATE} as state, created_at from purchase_order where id = $2 for update`, [now, id]);
  if (!rows[0]) throw new AppError('not_found', '없는 발주서예요.', 404);
  if (rows[0].state === 'sent') throw new AppError('sent', '이미 보낸 발주서예요.', 409);
  if (rows[0].state === 'sending') throw new AppError('sending', '다른 휴대폰에서 지금 보내고 있어요.', 409);
  return rows[0];
}

/** An email cannot be taken back, so it goes out only after the order is safely stored, and never inside a transaction. */
async function deliver(app: FastifyInstance, orderId: string) {
  const { rows } = await app.db.query<{ mail_to: string; subject: string; body: string; name: string; email: string }>(
    `select o.mail_to, o.subject, o.body, s.name, s.email from purchase_order o, store s where o.id = $1 and o.state = 'sending'`,
    [orderId],
  );
  const mail = rows[0];
  if (!mail) return;
  let sent: { id: string };
  try {
    sent = await app.mailer.send({ id: orderId, to: mail.mail_to, replyTo: mail.email, fromName: mail.name, subject: mail.subject, text: mail.body });
  } catch (error) {
    app.log.error(error);
    await app.db.query('update purchase_order set state = $2, error = $3 where id = $1', [orderId, error instanceof MaybeSent ? 'unsure' : 'failed', (error as Error).message]);
    return;
  }
  await inTx(app.db, async (tx) => {
    await lockCart(tx);
    await markSent(tx, orderId, sent.id, app.now());
  });
}

/** Like `write`, but the email goes out between storing the order and answering. The same request again only tells how it went. */
async function send(app: FastifyInstance, req: FastifyRequest, prepare: (tx: Tx) => Promise<string>): Promise<OrderResult> {
  const id = requestId(req);
  const { orderId, again } = await inTx(app.db, async (tx) => {
    await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [id]);
    const seen = await tx.query<{ body: { orderId: string } }>('select body from request_log where id = $1', [id]);
    if (seen.rows[0]) return { orderId: seen.rows[0].body.orderId, again: true };
    const orderId = await prepare(tx);
    await tx.query('insert into request_log (id, body, created_at) values ($1, $2, $3)', [id, JSON.stringify({ orderId }), app.now()]);
    return { orderId, again: false };
  });
  if (!again) await deliver(app, orderId);
  return result(app.db, orderId, app.now());
}

export const WHY = {
  failed: (error: string | null) => (error === MAIL_NOT_SET ? '서버에 이메일 설정이 아직 없어요.' : '메일 서버가 받지 않았어요.'),
  unsure: () => '메일이 갔는지 확인하지 못했어요.',
};

async function result(db: Db | Tx, orderId: string, now: Date): Promise<OrderResult> {
  const { rows } = await db.query<{ state: OrderResult['state']; error: string | null }>(`select ${STATE} as state, error from purchase_order where id = $2`, [now, orderId]);
  if (!rows[0]) throw new AppError('not_found', '없는 발주서예요.', 404);
  const { state, error } = rows[0];
  return { orderId, state, ...(state === 'failed' || state === 'unsure' ? { message: WHY[state](error) } : {}) };
}

export function sendRoutes(app: FastifyInstance) {
  app.get('/api/orders/preview/:id', async (req): Promise<OrderPreview> => {
    const supplier = await findSupplier(app.db, idParam(req, '없는 거래처예요.'));
    const lines = await draftOf(app.db, supplier.id);
    if (!lines.length) throw new AppError('empty', NOTHING, 404);
    return { supplier: supplier.name, to: supplier.email, ...(await mailFor(app.db, supplier, lines, dayIn(app.timeZone, app.now()))) };
  });

  app.post('/api/orders', async (req) => {
    const order = Order.parse(req.body);
    return send(app, req, (tx) => createOrder(tx, order, app.now(), app.timeZone));
  });

  write(app, 'POST', '/api/orders/:id/sent', z.unknown(), async (tx, _input, req) => {
    const id = idParam(req, '없는 발주서예요.');
    const { state, created_at } = await lockUnsent(tx, id, app.now());
    // An email that surely did not go out: the goods were ordered some other way, just now.
    if (state === 'failed') await tx.query(`update purchase_order set via = 'copy', mail_to = null where id = $1`, [id]);
    await markSent(tx, id, null, state === 'failed' ? app.now() : created_at);
    return result(tx, id, app.now());
  });

  write(app, 'DELETE', '/api/orders/:id', z.unknown(), async (tx, _input, req) => {
    const id = idParam(req, '없는 발주서예요.');
    await lockUnsent(tx, id, app.now());
    await tx.query('delete from purchase_order where id = $1', [id]);
  });
}

/** Today's orders, and every one that did not surely go out. */
export async function recentOrders(db: Db | Tx, now: Date, timeZone: string): Promise<OrderNote[]> {
  type Line = OrderNote['lines'][number];
  type Row = Omit<OrderNote, 'lines' | 'message'> & Omit<Line, 'art'> & { error: string | null; art: string | null; sub: string };
  const { rows } = await db.query<Row>(
    `select o.id as "orderId", o.supplier_id as "supplierId", s.name as supplier, ${STATE.replaceAll('state', 'o.state').replaceAll('created_at', 'o.created_at')} as state, o.via, o.error,
       l.id as "lineId", p.id as "productId", p.name, p.size, c.art, p.sub, p.photo_id as "photoId", l.qty, l.unit
     from purchase_order o join supplier s on s.id = o.supplier_id join order_line l on l.order_id = o.id
       join supplier_item i on i.id = l.supplier_item_id join product p on p.id = i.product_id left join category c on c.id = p.category_id
     where o.state <> 'sent' or ${TODAY('o.sent_at')} order by o.created_at desc, o.id, l.sort`,
    [now, timeZone],
  );
  const orders = new Map<string, OrderNote>();
  for (const { orderId, supplierId, supplier, state, via, error, art, sub, ...line } of rows) {
    if (!orders.has(orderId)) orders.set(orderId, { orderId, supplierId, supplier, state, via, message: state === 'failed' || state === 'unsure' ? WHY[state](error) : null, lines: [] });
    orders.get(orderId)!.lines.push({ ...line, art: artOf(art, sub) });
  }
  return [...orders.values()];
}
