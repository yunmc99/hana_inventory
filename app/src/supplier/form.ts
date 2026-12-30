import { formatMoney, type Money, type SupplierInput, toMoney } from '@hana/core';

/** What is typed in the form, as typed. */
export type Form = { [K in keyof SupplierInput]: K extends 'emailLang' ? SupplierInput[K] : string };

const amount = (money: Money | null) => (money === null ? '' : formatMoney(money).slice(1));

export const EMPTY: SupplierInput = { name: '', email: null, emailLang: 'ko', phone: null, minOrder: null, shipFee: null, memo: '' };

export const formOf = ({ name, email, emailLang, phone, minOrder, shipFee, memo }: SupplierInput): Form => ({ name, email: email ?? '', emailLang, phone: phone ?? '', minOrder: amount(minOrder), shipFee: amount(shipFee), memo });

/** Turns what was typed into what the server takes, or says which line is wrong. */
export function read(form: Form): { problem: string } | { input: SupplierInput } {
  const name = form.name.trim();
  if (!name) return { problem: '이름을 적어 주세요.' };
  const [minOrder, shipFee] = [form.minOrder, form.shipFee].map((text) => (text.trim() ? (toMoney(text) ?? -1) : null)) as [Money | null, Money | null];
  if (minOrder !== null && minOrder < 0) return { problem: '최소 주문은 숫자로 적어 주세요.' };
  if (shipFee !== null && shipFee < 0) return { problem: '배송비는 숫자로 적어 주세요.' };
  return { input: { name, email: form.email.trim() || null, emailLang: form.emailLang, phone: form.phone.trim() || null, minOrder, shipFee, memo: form.memo.trim() } };
}
