import { formatMoney, parseCount, type ProductDetail, type ProductPatch, toMoney } from '@hana/core';

type Known = Pick<ProductDetail, 'name' | 'size' | 'categoryId' | 'sub' | 'price' | 'perBox'>;
export type Values = Required<ProductPatch>;
/** What is typed in the form, as typed. */
export type Form = { name: string; size: string; categoryId: string | null; sub: string; price: string; perBox: string; count: string };

export const formOf = (p: Partial<Known> & { count?: number }): Form => ({
  name: p.name ?? '',
  size: p.size ?? '',
  categoryId: p.categoryId ?? null,
  sub: p.sub ?? '',
  price: p.price == null ? '' : formatMoney(p.price).slice(1),
  perBox: p.perBox == null ? '' : String(p.perBox),
  count: p.count === undefined ? '' : String(p.count),
});

type Read = { problem: string } | { values: Values; count: number | null };

/** Turns what was typed into values, or says which box is wrong. */
export function read(form: Form): Read {
  const name = form.name.trim();
  if (!name) return { problem: '이름을 넣어 주세요' };
  const price = form.price.trim() ? toMoney(form.price) : null;
  if (form.price.trim() && (price === null || price < 0)) return { problem: '판매가는 숫자로 넣어 주세요' };
  const perBox = parseCount(form.perBox);
  if (form.perBox.trim() && !perBox) return { problem: '1박스 개수는 1 이상 숫자로 넣어 주세요' };
  const count = parseCount(form.count);
  if (form.count.trim() && count === null) return { problem: '지금 개수는 숫자로 넣어 주세요' };
  return { values: { name, size: form.size.trim(), categoryId: form.categoryId, sub: form.sub, price, perBox }, count };
}

/** Only what the person changed is sent, so another phone's change to another box stays. */
export const changes = <T extends object>(before: Record<keyof T, unknown>, after: T) => Object.fromEntries(Object.entries(after).filter(([key, value]) => value !== before[key as keyof T])) as Partial<T>;
