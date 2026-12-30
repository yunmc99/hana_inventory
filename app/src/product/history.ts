import { type HistoryRow, qtyText } from '@hana/core';

/** What there is to say about an order that did not come, or not all of it. */
export function orderText({ order }: HistoryRow): string | null {
  if (!order || order.state === 'done') return null;
  return order.state === 'out' ? '품절이었음' : `${qtyText(order.left, order.unit)} ${order.state === 'open' ? '오는 중' : '안 옴'}`;
}

/** An order that is not here is no purchase yet. */
export const wasBought = (row: HistoryRow) => orderText(row) === null;
