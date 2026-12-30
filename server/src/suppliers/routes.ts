import { eachPrice, MAX_COUNT, nameKey, type PriceResult } from '@hana/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { cleanEmail } from '../auth/account';
import { dayIn } from '../day';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { write } from '../once';
import { idParam } from '../params';
import { stopPreview, supplierDetail, supplierList } from './queries';

const NO_NAME = '이름을 적어 주세요.';
const Money = z.int().min(0);
/** What someone left empty is not there. */
const Optional = (max: number) => z.string().trim().max(max).nullable().transform((s) => s || null);

const Fields = z.strictObject({
  name: z.string().trim().max(60).refine((name) => nameKey(name), NO_NAME),
  email: Optional(200).transform((s) => s && cleanEmail(s)).pipe(z.email('이메일 주소를 다시 봐 주세요. 예: order@company.com').nullable()),
  emailLang: z.enum(['ko', 'en']),
  phone: Optional(40),
  minOrder: Money.nullable(),
  shipFee: Money.nullable(),
  memo: z.string().trim().max(300),
});
const Patch = Fields.partial();
const Input = Patch.required({ name: true });

const Price = z.strictObject({ unit: z.enum(['box', 'each', 'lb']), price: z.int().min(1), perBox: z.int().min(1).max(MAX_COUNT).nullable() });
const Undo = z.strictObject({ priceId: z.uuid(), perBox: z.int().min(1).nullable() });

const COLUMNS = { name: 'name', email: 'email', emailLang: 'email_lang', phone: 'phone', minOrder: 'min_order', shipFee: 'ship_fee', memo: 'memo' } as const;

/** Fills the given columns of a supplier. Two companies with the same name could not be told apart on an invoice. */
async function save(tx: Tx, id: string, input: z.output<typeof Patch>) {
  if (input.name !== undefined) {
    const taken = await tx.query('select 1 from supplier where name_key = $1 and id <> $2', [nameKey(input.name), id]);
    if (taken.rowCount) throw new AppError('taken', '이미 있는 거래처예요.', 409);
    await tx.query('update supplier set name_key = $2 where id = $1', [id, nameKey(input.name)]);
  }
  for (const [key, column] of Object.entries(COLUMNS)) {
    const value = input[key as keyof typeof COLUMNS];
    if (value !== undefined) await tx.query(`update supplier set ${column} = $2 where id = $1`, [id, value]);
  }
}

async function lockItem(tx: Tx, id: string) {
  const { rows } = await tx.query<{ per_box: number | null }>('select per_box from supplier_item where id = $1 for update', [id]);
  if (!rows[0]) throw new AppError('not_found', '없는 거래처 상품이에요.', 404);
  return rows[0];
}

export function supplierRoutes(app: FastifyInstance) {
  const supplierId = (req: Parameters<typeof idParam>[0]) => idParam(req, '없는 거래처예요.');
  const lock = async (tx: Tx, id: string) => {
    const { rowCount } = await tx.query('select 1 from supplier where id = $1 for update', [id]);
    if (!rowCount) throw new AppError('not_found', '없는 거래처예요.', 404);
  };

  app.get('/api/suppliers', async () => supplierList(app.db, app.timeZone));
  app.get('/api/suppliers/:id', { config: { long: true } }, async (req) => supplierDetail(app.db, supplierId(req), app.timeZone));
  app.get('/api/suppliers/:id/stop-preview', async (req) => stopPreview(app.db, supplierId(req)));

  write(app, 'POST', '/api/suppliers', Input, async (tx, input) => {
    const { rows } = await tx.query<{ id: string }>('insert into supplier (name, name_key) values ($1, $2) on conflict do nothing returning id', [input.name, nameKey(input.name)]);
    if (!rows[0]) throw new AppError('taken', '이미 있는 거래처예요.', 409);
    await save(tx, rows[0].id, input);
    return { id: rows[0].id };
  });

  write(app, 'PATCH', '/api/suppliers/:id', Patch, async (tx, input, req) => {
    const id = supplierId(req);
    await lock(tx, id);
    await save(tx, id, input);
  });

  write(app, 'DELETE', '/api/suppliers/:id', z.unknown(), async (tx, _input, req) => {
    const id = supplierId(req);
    await lock(tx, id);
    const used = await tx.query('select 1 where exists (select 1 from supplier_item where supplier_id = $1) or exists (select 1 from purchase_order where supplier_id = $1) or exists (select 1 from invoice where supplier_id = $1)', [id]);
    if (used.rowCount) throw new AppError('in_use', '거래 기록이 있어서 지울 수 없어요. 거래 중지를 쓰세요.', 409);
    await tx.query('delete from supplier where id = $1', [id]);
  });

  for (const [action, status] of [['stop', 'stopped'], ['resume', 'active']] as const) {
    write(app, 'POST', `/api/suppliers/:id/${action}`, z.unknown(), async (tx, _input, req) => {
      const id = supplierId(req);
      await lock(tx, id);
      await tx.query('update supplier set status = $2 where id = $1', [id, status]);
    });
  }

  write(app, 'PUT', '/api/supplier-items/:id/price', Price, async (tx, { unit, price, perBox }, req): Promise<PriceResult> => {
    const id = idParam(req, '없는 거래처 상품이에요.');
    const before = await lockItem(tx, id);
    if (unit === 'box' && !perBox) throw new AppError('no_per_box', '1박스에 몇 개인지 먼저 넣어 주세요.');
    const { rows } = await tx.query<{ id: string }>(
      `insert into price_history (supplier_item_id, unit, unit_price, each_price, on_date, source, created_at) values ($1, $2, $3, $4, $5, 'manual', $6) returning id`,
      [id, unit, price, eachPrice(price, unit, perBox), dayIn(app.timeZone, app.now()), app.now()],
    );
    if (perBox) await tx.query('update supplier_item set per_box = $2, per_box_ok = true where id = $1', [id, perBox]);
    return { priceId: rows[0]!.id, perBox: before.per_box };
  });

  write(app, 'POST', '/api/supplier-items/:id/price/undo', Undo, async (tx, { priceId, perBox }, req) => {
    const id = idParam(req, '없는 거래처 상품이에요.');
    await lockItem(tx, id);
    const { rows } = await tx.query<{ id: string }>('select id from price_history where supplier_item_id = $1 order by created_at desc, id limit 1', [id]);
    const undone = rows[0]?.id === priceId && (await tx.query(`delete from price_history where id = $1 and source = 'manual'`, [priceId])).rowCount;
    if (!undone) throw new AppError('changed_since', '그 뒤에 가격이 또 바뀌었어요.', 409);
    await tx.query('update supplier_item set per_box = $2, per_box_ok = per_box_ok and per_box is not distinct from $2::int where id = $1', [id, perBox]);
  });
}
