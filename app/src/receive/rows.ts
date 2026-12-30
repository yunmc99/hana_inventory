import { countText, formatMoney, type InvoiceView, type LineView, type Money, parseCount, qtyText, stockCount } from '@hana/core';
import { nameOf, oneOf } from './questions';

export interface Row {
  name: string;
  qty: string;
  sub: string;
  /** Not what the paper says. */
  low?: true;
}

/** How many pieces it is, when that is known. */
const pieces = (l: LineView, got: number | null) => (got === null || !l.unit ? null : stockCount({ got, unit: l.unit, perBox: l.perBox, lbCount: l.lbCount }));
const minus = (text: string) => text.replace('-', '−');

/** One line of the list: what it is, how much came, and what there is to say about it. */
export function rowOf(l: LineView): Row {
  const { qty, unit, got } = l;
  const name = nameOf(l);
  const printed = qty === null || !unit ? '' : minus(qtyText(qty, unit));
  if (l.state === 'out') return { name, qty: '품절', sub: '재고에 안 넣어요', low: true };
  if (l.state === 'later') return { name, qty: '나중에', sub: `${printed}, 어느 상품인지 아직 몰라요` };
  if (qty !== null && qty < 0) return { name, qty: printed, sub: got === 0 ? '재고는 그대로예요' : `${countText(Math.abs(pieces(l, qty) ?? 0))}개를 재고에서 빼요` };
  const off = l.state === 'ok' && got !== null && qty !== null && got !== qty ? got - qty : 0;
  if (off && got === 0) return { name, qty: '안 옴', sub: `invoice에는 ${printed}`, low: true };
  const n = l.supply ? null : pieces(l, got ?? qty);
  const count = n !== null && unit !== 'each' ? `${countText(n)}개` : '';
  if (off) return { name, qty: `${qtyText(got!, unit!)} 옴`, sub: [l.supply ? '소모품' : count, `${qtyText(Math.abs(off), unit!)} ${off < 0 ? '덜' : '더'} 옴`].filter(Boolean).join(', '), low: true };
  if (l.supply) return { name, qty: printed, sub: '소모품, 재고에 안 넣어요' };
  const price = l.unitPrice === null ? '' : l.unitPrice === 0 ? '무상' : `${oneOf(unit)} ${formatMoney(l.unitPrice)}`;
  return { name, qty: printed, sub: [count, price].filter(Boolean).join(', ') };
}

/** The line to look at after this one: the next below that is not checked, else the first. */
export function nextOf(lines: LineView[], after?: string): string | undefined {
  const open = lines.filter((l) => l.state === 'check');
  const from = lines.findIndex((l) => l.id === after);
  return (open.find((l) => lines.indexOf(l) > from) ?? open[0])?.id;
}

/** What somebody just said came: boxes or pieces, or the pieces of something sold by weight. It counts until the server has told us its own view. */
export type Answers = Record<string, { got: number; until: number }>;

/** `readAt` is when the lines were read from the server. */
export const withAnswers = (lines: LineView[], answers: Answers, readAt: number): LineView[] =>
  lines.map((l) => {
    const said = answers[l.id];
    if (!said || readAt > said.until) return l;
    return { ...l, state: 'ok', ...(l.unit === 'lb' ? { lbCount: said.got, got: said.got ? l.qty : 0 } : { got: said.got }) };
  });

/** "12가지, 240개": what goes into the stock. */
export function summary(lines: LineView[]): string {
  const goods = lines.filter((l) => l.product && l.state === 'ok' && l.got !== null && l.got > 0);
  const n = goods.reduce((sum, l) => sum + (pieces(l, l.got) ?? 0), 0);
  return n ? `${countText(new Set(goods.map((l) => l.product!.id)).size)}가지, ${countText(n)}개` : '재고에 넣을 것이 없어요';
}

/** What came as far as we know: what somebody said, else what is printed. Pounds say nothing about the count. */
export const came = (l: LineView): number | null => (l.unit === 'lb' ? l.lbCount : (l.got ?? l.qty));

/** What is written down when that many came. */
export function gotNote(l: LineView, got: number): string {
  if (got === 0) return '안 온 것으로 적고 재고에 안 넣어요';
  if (l.unit === 'lb') return `재고에 ${countText(got)}개를 넣어요`;
  const off = got - l.qty!;
  if (!off) return 'invoice와 같아요';
  const n = l.supply ? null : pieces(l, got);
  const words = `${qtyText(Math.abs(off), l.unit!)} ${off < 0 ? '덜' : '더'} 온 것으로 적`;
  return n === null ? `${words}어요` : `${words}고 ${countText(n)}개${off < 0 ? '만' : '를'} 넣어요`;
}

/** In 1/10000 dollars. */
const CENT = 100;

export function priceStep(before: Money, after: Money): { text: string; up: boolean } {
  const [up, by] = [after > before, Math.abs(after - before)];
  const much = by >= 100 * CENT ? formatMoney(by) : by < CENT / 10 ? '1센트 안 되게' : `${Math.round(by / (CENT / 10)) / 10}센트`;
  return { text: `${much} ${up ? '오름' : '내림'}`, up };
}

export interface LeftOut {
  key: string;
  name: string;
  note: string;
  /** The line that still waits for an answer. */
  line?: string;
}

const WHY = { uncounted: '안 센 상품이라 재고는 미확인이에요', counted: '재고를 셀 때 같이 셌어요', received: '먼저 받았을 때 넣었어요' };

/** What is on a done invoice, or was ordered, and did not go into the stock. What somebody can still do something about comes first. */
export function leftOut({ lines, done, problems, counted }: Pick<InvoiceView, 'lines' | 'done' | 'problems' | 'counted'>): LeftOut[] {
  const uncertain = (l: LineView) => problems.includes('counted') && !!l.product && counted.includes(l.product.name);
  const open = lines.filter((l) => l.state === 'ask' || l.state === 'later' || l.state === 'check' || uncertain(l)).map((l) => ({ key: l.id, name: nameOf(l), note: '나중에 정하기', line: l.id }));
  const short = lines.flatMap((l): LeftOut[] => {
    if (l.state === 'out') return [{ key: l.id, name: nameOf(l), note: '품절' }];
    if (l.state !== 'ok' || l.got === null || l.qty === null || l.qty <= l.got) return [];
    return [{ key: l.id, name: nameOf(l), note: l.got === 0 ? `${qtyText(l.qty, l.unit!)} 안 옴` : `${qtyText(l.qty - l.got, l.unit!)} 덜 옴` }];
  });
  const waiting = done!.waiting.map((w, i) => ({ key: `wait ${i}`, name: w.name, note: `${qtyText(w.qty, w.unit)} 아직 안 옴` }));
  const known = done!.notAdded.map((n) => ({ key: `${n.productId} ${n.why}`, name: n.name, note: `${countText(n.count)}개, ${WHY[n.why]}` }));
  return [...open, ...short, ...waiting, ...known];
}

/** The latest such day that is not in the future. Nobody writes the year of an invoice that just came. */
export function dayOf(month: string, day: string, now = new Date()): string | null {
  const [m, d] = [parseCount(month), parseCount(day)];
  if (!m || !d) return null;
  for (const year of [now.getFullYear(), now.getFullYear() - 1]) {
    const that: Date = new Date(year, m - 1, d);
    if (that.getMonth() === m - 1 && that.getDate() === d && that <= now) return [year, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('-');
  }
  return null;
}

/** What the paper says it costs, and whether its lines add up to that. */
export function totalOf({ total, sum }: Pick<InvoiceView, 'total' | 'sum'>): { sum: string; note: string; low: boolean } {
  return { sum: formatMoney(total ?? sum), note: total === null ? '합계 못 읽음' : total === sum ? '합계 맞음' : '합계 안 맞음', low: total !== sum };
}
