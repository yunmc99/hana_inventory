import { formatMoney, lineAmount, type LineView, qtyText, toMoney, type Unit } from '@hana/core';

/** What is typed about one line of the paper, as typed. */
export type Form = { code: string; name: string; qty: string; unit: Unit | null; price: string; amount: string };

const money = (m: number | null) => (m === null ? '' : formatMoney(m).replace('$', ''));

/** What goes back has a negative quantity here, wherever the paper has its minus. */
const sentBack = ({ qty, unitPrice }: Pick<LineView, 'qty' | 'unitPrice'>) => qty !== null && unitPrice !== null && unitPrice < 0;

export const formOf = (l: Pick<LineView, 'code' | 'name' | 'qty' | 'unit' | 'unitPrice' | 'amount'>): Form => ({
  code: l.code ?? '',
  name: l.name,
  qty: l.qty === null ? '' : String(sentBack(l) ? -Math.abs(l.qty) : l.qty),
  unit: l.unit,
  price: money(l.unitPrice && Math.abs(l.unitPrice)),
  amount: money(l.amount),
});

export function qtyOf(text: string): number | null {
  const typed = text.replace(/[\s,]/g, '');
  return /^-?\d{1,6}(\.\d{1,3})?$/.test(typed) && Number(typed) ? Number(typed) : null;
}

/** What the quantity and the price make, and whether that is what the paper says. */
export function fits({ qty, unit, price, amount }: Form): { text: string; ok: boolean | null } | null {
  const [n, each, sum] = [qtyOf(qty), toMoney(price), toMoney(amount)];
  if (n === null || each === null || !unit) return null;
  const made = lineAmount(n, each);
  const text = `${qtyText(n, unit)}면 ${formatMoney(made)}`;
  return sum === null ? { text, ok: null } : { text: `${text}, invoice 금액은 ${formatMoney(sum)}`, ok: sum === made };
}

export type Fixed = { code: string; qty: number; unit: Unit; unitPrice: number; amount: number };

export function read(form: Form): { problem: string } | { fix: Fixed } {
  const qty = qtyOf(form.qty);
  if (qty === null) return { problem: '수량은 숫자로 넣어 주세요' };
  if (!form.unit) return { problem: '박스인지 낱개인지 골라 주세요' };
  if (form.unit !== 'lb' && !Number.isInteger(qty)) return { problem: '박스와 개수는 소수 없이 넣어 주세요' };
  const unitPrice = toMoney(form.price);
  if (unitPrice === null || unitPrice < 0) return { problem: '가격은 숫자로 넣어 주세요' };
  const amount = form.amount.trim() ? toMoney(form.amount) : lineAmount(qty, unitPrice);
  if (amount === null) return { problem: '금액은 숫자로 넣어 주세요' };
  return { fix: { code: form.code.trim(), qty, unit: form.unit, unitPrice, amount } };
}
