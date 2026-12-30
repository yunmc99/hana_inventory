import type { DoneView, InvoiceView, ProductDetail, ReadPage } from '@hana/core';
import { expect } from 'vitest';
import { item } from './fake-reader';
import type { TestApp } from './helpers';
import { shop } from './shop';

export const DAY = 86_400_000;
export const CHIPS = item('NS2140', 'SHRIMP CHIPS SPICY', 3, '22.00');
export const STICKS = item('NS2155', 'CHOCO STICK ORIGINAL', 1, '36.00', { size: '40/47G' });

/** Short ways to put invoices in and to say what a person says about them. */
export const receiving = (t: TestApp) => {
  const s = shop(t);

  const view = async (id: string): Promise<InvoiceView> => {
    const res = await t.get(`/api/invoices/${id}`);
    expect(res.statusCode, res.body).toBe(200);
    return res.json();
  };
  const photo = async () => (await t.one<{ id: string }>(`insert into file (mime, bytes, sha256, created_at) values ('image/jpeg', 'a big photo', '', $1) returning id`, [new Date(t.clock.at)])).id;
  /** Puts these pages in and waits until they are read. */
  async function put(...pages: ReadPage[]): Promise<string> {
    t.reader.will(...pages);
    const photoIds: string[] = [];
    for (const _ of pages) photoIds.push(await photo());
    const { id } = (await good(await t.post('/api/invoices', { photoIds }))) as { id: string };
    await t.app.reading.idle();
    return id;
  }
  /** Photographs a page of it (again). */
  async function again(id: string, n: number, read: ReadPage) {
    t.reader.will(read);
    await good(await t.put(`/api/invoices/${id}/pages/${n}`, { photoId: await photo() }));
    await t.app.reading.idle();
  }
  async function good(res: { statusCode: number; body: string; json: () => unknown }) {
    expect(res.statusCode, res.body).toBe(200);
    return res.json();
  }
  const say = async (id: string, line: string, body: object) => good(await t.post(`/api/invoices/${id}/lines/${line}`, body));
  const problem = async (id: string, kind: string, value: unknown) => good(await t.post(`/api/invoices/${id}/problem`, { kind, value }));
  /** Whether the goods were on the shelf when somebody counted, for every product it is asked about now. */
  const counted = async (id: string, value: boolean) => good(await t.post(`/api/invoices/${id}/problem`, { kind: 'counted', value, products: (await view(id)).counted }));
  /** Says yes to every line that asks nothing. */
  async function check(id: string, got: Record<string, number> = {}) {
    for (const line of (await view(id)).lines) if (line.state === 'check') await say(id, line.id, got[line.code!] === undefined ? { ok: true } : { got: got[line.code!] });
  }
  const finish = async (id: string) => (await good(await t.post(`/api/invoices/${id}/finish`))) as DoneView;
  const cancel = async (id: string) => (await good(await t.post(`/api/invoices/${id}/cancel`))) as { zeroed: string[] };
  const product = async (id: string): Promise<ProductDetail> => (await t.get(`/api/products/${id}`)).json();
  const stock = async (id: string) => (await product(id)).stock;
  const count = async (id: string, set: number) => good(await t.post(`/api/products/${id}/stock`, { set }));
  const last = async (id: string) => (await product(id)).items.map((i) => i.last && [i.last.unit, i.last.unitPrice, i.last.eachPrice, i.last.date]);
  const receipts = async () => (await t.db.query('select remaining from pre_receipt order by created_at')).rows.map((r) => r.remaining);

  /** Everything so far happened a month ago, and no invoice is on its way. */
  async function longAgo() {
    await t.db.query('delete from pre_receipt');
    await t.db.query('update product set counted_at = $1 where counted_at is not null', [new Date(t.clock.at - 30 * DAY)]);
  }
  /** 가나상사 sells shrimp chips (NS2140) and choco sticks (NS2155). Both were counted a month ago: 3 pieces. */
  async function two() {
    const [chips, sticks] = [await s.add('새우칩', 3), await s.add('초코스틱', 3)];
    const chipsItem = await s.sells(chips, '가나상사', 200_000, { code: 'NS2140', size: '20/75G', perBox: 20, date: '2026-12-01' });
    const sticksItem = await s.sells(sticks, '가나상사', 360_000, { code: 'NS2155', size: '40/47G', perBox: 40, date: '2026-12-01' });
    await longAgo();
    return { chips, sticks, chipsItem, sticksItem };
  }
  return { s, view, put, again, photo, good, say, problem, counted, check, finish, cancel, product, stock, count, last, receipts, longAgo, two };
};
