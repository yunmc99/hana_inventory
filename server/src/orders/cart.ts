import { artOf, type CartData, type CartLine, type CartStart, type CartSupplier, type Choice, sumUp, unitCost } from '@hana/core';
import { lowRows, TODAY } from '../dashboard/queries';
import type { Db, Tx } from '../db';
import { AppError } from '../errors';
import { supplierItems } from '../products/queries';
import { recentOrders } from './send';

/** The shop has one draft, so its changes go one after another. Otherwise two phones could pick two companies for one product. */
export const lockCart = (tx: Tx) => tx.query(`select pg_advisory_xact_lock(hashtextextended('cart', 0))`);

export async function putLine(tx: Tx, productId: string, { supplierItemId, qty, unit }: Choice, now: Date) {
  await lockCart(tx);
  const { rows } = await tx.query<{ status: string; stopped: boolean }>(
    `select p.status, s.status = 'stopped' as stopped from supplier_item i join product p on p.id = i.product_id join supplier s on s.id = i.supplier_id
     where i.id = $1 and p.id = $2`,
    [supplierItemId, productId],
  );
  if (!rows[0]) throw new AppError('bad_input', '이 상품을 안 파는 거래처예요. 다시 골라 주세요.');
  if (rows[0].status !== 'active') throw new AppError('stopped', '판매를 중지한 상품이에요.', 409);
  if (rows[0].stopped) throw new AppError('stopped', '거래를 중지한 거래처예요.', 409);
  await tx.query('delete from cart_line where supplier_item_id in (select id from supplier_item where product_id = $1)', [productId]);
  await tx.query('insert into cart_line (supplier_item_id, qty, unit, updated_at) values ($1, $2, $3, $4)', [supplierItemId, qty, unit, now]);
}

/** Fills the draft with everything that is running low. What a person picked stays; what the app picked is picked again. */
export async function startCart(tx: Tx, now: Date, timeZone: string): Promise<CartStart> {
  await lockCart(tx);
  await tx.query(`delete from cart_line where auto or (qty = 0 and not ${TODAY('updated_at')})`, [now, timeZone]);
  const picks = (await lowRows(tx, now, timeZone)).flatMap(({ id, pick }) => (pick ? [{ productId: id, ...pick }] : []));
  // The company it was picked from is out, but another one sells it. The quantity is still what the person wanted.
  const { rows: moved } = await tx.query<{ name: string; supplier: string }>(
    `with gone as (
       delete from cart_line l using supplier_item i, supplier s
       where i.id = l.supplier_item_id and s.id = i.supplier_id and s.status = 'stopped' and l.qty > 0 and i.product_id = any($1) returning i.product_id, l.qty, l.unit
     ), put as (
       insert into cart_line (supplier_item_id, qty, unit, updated_at)
       select x.item, g.qty, g.unit, $3 from gone g join unnest($1::uuid[], $2::uuid[]) as x (product, item) on x.product = g.product_id returning supplier_item_id
     )
     select p.name, s.name as supplier from put join supplier_item i on i.id = put.supplier_item_id join product p on p.id = i.product_id join supplier s on s.id = i.supplier_id
     order by p.name collate "ko-x-icu", p.id`,
    [picks.map((p) => p.productId), picks.map((p) => p.supplierItemId), now],
  );
  await tx.query(
    `insert into cart_line (supplier_item_id, qty, unit, auto, updated_at) select id, qty, unit, true, $4 from unnest($1::uuid[], $2::int[], $3::text[]) as x (id, qty, unit)
     on conflict do nothing`,
    [picks.map((p) => p.supplierItemId), picks.map((p) => p.qty), picks.map((p) => p.unit), now],
  );
  return { moved };
}

type Row = Omit<CartLine, 'art' | 'cost' | 'costDate'> &
  Pick<CartSupplier, 'supplierId' | 'supplier' | 'email' | 'minOrder' | 'shipFee'> & { art: string | null; sub: string; why: string | null };

/** Joining products can leave one with several lines. The latest pick stays. */
export const oneLine = (tx: Tx, productId: string) =>
  tx.query(
    `delete from cart_line where supplier_item_id in (
       select l.supplier_item_id from cart_line l join supplier_item i on i.id = l.supplier_item_id where i.product_id = $1 order by l.auto, l.updated_at desc, i.id offset 1)`,
    [productId],
  );

/** Whatever is on its way is no longer about to be ordered, from no company. */
export const dropOrdered = (tx: Tx, orderId: string) =>
  tx.query(
    `delete from cart_line where supplier_item_id in (
       select other.id from order_line l join supplier_item i on i.id = l.supplier_item_id join supplier_item other on other.product_id = i.product_id where l.order_id = $1)`,
    [orderId],
  );

export async function cartData(db: Db | Tx, now: Date, timeZone: string): Promise<CartData> {
  const { rows } = await db.query<Row>(
    `select l.supplier_item_id as "supplierItemId", l.qty, l.unit, p.id as "productId", p.name, p.size, c.art, p.sub, p.photo_id as "photoId", coalesce(i.per_box, p.per_box) as "perBox",
       s.id as "supplierId", s.name as supplier, s.email, s.min_order as "minOrder", s.ship_fee as "shipFee",
       case when p.status <> 'active' then '판매 중지' when s.status = 'stopped' then '거래 중지' end as why
     from cart_line l join supplier_item i on i.id = l.supplier_item_id join supplier s on s.id = i.supplier_id
       join product p on p.id = i.product_id left join category c on c.id = p.category_id
     where l.qty > 0 order by s.name collate "ko-x-icu", s.id, p.name collate "ko-x-icu", i.id`,
  );
  const items = new Map([...(await supplierItems(db, rows.map((r) => r.productId))).values()].flat().map((i) => [i.id, i]));
  const suppliers = new Map<string, CartSupplier>();
  const dropped: CartData['dropped'] = [];
  for (const { supplierId, supplier, email, minOrder, shipFee, why, art, sub, ...line } of rows) {
    if (why) {
      dropped.push({ name: line.name, why });
      continue;
    }
    if (!suppliers.has(supplierId)) suppliers.set(supplierId, { supplierId, supplier, email, minOrder, shipFee, lines: [], total: 0, unknownPrices: 0, short: null });
    const item = items.get(line.supplierItemId)!;
    const cost = unitCost({ ...item, perBox: line.perBox }, line.unit);
    suppliers.get(supplierId)!.lines.push({ ...line, art: artOf(art, sub), cost, costDate: item.last?.date ?? null });
  }
  return { suppliers: [...suppliers.values()].map((s) => ({ ...s, ...sumUp(s.lines, s.minOrder) })), dropped, orders: await recentOrders(db, now, timeZone) };
}
