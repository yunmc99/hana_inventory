/** Whole number of 1/10000 dollars, so $1.3125 is exact. */
export type Money = number;
export type PriceUnit = 'box' | 'each' | 'lb';

export function toMoney(text: string): Money | null {
  const m = /^(-?)\$?(\d+(?:\.\d+)?|\.\d+)$/.exec(text.replace(/[\s,]/g, ''));
  if (!m) return null;
  const value = Math.round(Number(m[2]) * 10_000);
  return m[1] ? -value : value;
}

export function formatMoney(m: Money): string {
  const [whole, part] = (Math.abs(m) / 10_000).toFixed(4).split('.') as [string, string];
  const cents = part.replace(/0{1,2}$/, '');
  return `${m < 0 ? '-' : ''}$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}

/** Quantity times unit price, rounded to a cent the way an invoice prints it. */
export function lineAmount(qty: number, unit: Money): Money {
  return Math.round(Number(((qty * unit) / 100).toFixed(6))) * 100;
}

export function eachPrice(unitPrice: Money, unit: PriceUnit, perBox: number | null): Money | null {
  if (unit === 'each') return unitPrice;
  if (unit === 'box' && perBox) return Math.round(unitPrice / perBox);
  return null;
}
