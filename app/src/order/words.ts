import { formatMoney, type LowRow, type Money, type OrderUnit, type ProductRow, type SupplierItemRow, unitCost } from '@hana/core';
import { dayText } from '../ui/date';

/** The sum of an order is a guess from old prices, so parts of a cent say nothing. */
export const about = (money: Money) => `약 ${formatMoney(Math.round(money / 100) * 100)}`;

/** Where the price of one piece would stand. */
export function pieceText({ last }: Pick<SupplierItemRow, 'last'>): string {
  if (!last) return '가격 모름';
  if (last.eachPrice !== null) return formatMoney(last.eachPrice);
  return `${last.unit === 'lb' ? '1파운드' : '1박스'} ${formatMoney(last.unitPrice)}`;
}

const UNIT = { box: '1박스', lb: '1파운드' };

/** "12월 12일, 1박스 $22.00": the last time it was bought there. The price of one piece stands beside it already. */
export const lastText = ({ last }: Pick<SupplierItemRow, 'last'>) => (last ? [dayText(last.date), last.unit !== 'each' && `${UNIT[last.unit]} ${formatMoney(last.unitPrice)}`].filter(Boolean).join(', ') : undefined);

/** Some companies do not say how many a box holds; then the product itself may know. */
export const costOf = (item: SupplierItemRow, product: Pick<ProductRow, 'perBox'>, unit: OrderUnit) => unitCost({ ...item, perBox: item.perBox ?? product.perBox }, unit);

export const leftText = (stock: number | null) => (stock === null ? '재고 미확인' : stock === 0 ? '다 떨어짐' : `${stock.toLocaleString('en-US')}개 남음`);

export const unitName = (unit: OrderUnit) => (unit === 'box' ? '1박스' : '1개');

export const offerOf = (p: Pick<LowRow, 'offers'>, supplierItemId: string | undefined) => p.offers.find((o) => o.item.id === supplierItemId);
