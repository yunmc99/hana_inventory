import { type BoughtRow, eachPrice, formatMoney, type Money, parseCount, type PriceInput, toMoney } from '@hana/core';

export type PriceForm = { unit: 'box' | 'lb'; price: string; perBox: string };
export const UNIT_NAME = { box: '1박스', lb: '1파운드' };

/** The last price as the price of a box, which is what an invoice says. */
export function priceOf({ perBox, last }: Pick<BoughtRow, 'perBox' | 'last'>): PriceForm {
  const unit = last?.unit === 'lb' ? 'lb' : 'box';
  const price = !last ? null : last.unit === 'each' ? perBox && last.unitPrice * perBox : last.unitPrice;
  return { unit, price: price ? formatMoney(price).slice(1) : '', perBox: perBox === null ? '' : String(perBox) };
}

export function readPrice({ unit, price: typed, perBox: count }: PriceForm): { problem: string } | { input: PriceInput; each: Money | null } {
  const price = toMoney(typed);
  if (!price || price < 0) return { problem: `${UNIT_NAME[unit]} 가격을 적어 주세요.` };
  const perBox = parseCount(count) || null;
  if (unit === 'box' && !perBox) return { problem: '1박스에 몇 개인지 적어 주세요.' };
  return { input: { unit, price, perBox }, each: eachPrice(price, unit, perBox) };
}
