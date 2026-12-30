import { type CartStart, countText, type LineStock } from '@hana/core';

type Named = { lineId: string; name: string }[];
const nameOf = (lines: Named, { lineId }: LineStock) => lines.find((l) => l.lineId === lineId)?.name ?? '';

/** What came in, and what that made of the stock. */
export function receivedText(supplier: string, lines: Named, stocks: LineStock[]): string {
  const [first] = stocks;
  if (first && stocks.length === 1) return `${nameOf(lines, first)} 받음${first.stock === null ? '. 안 센 상품이라 재고는 미확인이에요' : `, 재고 ${countText(first.stock)}개`}`;
  const uncounted = stocks.filter((s) => s.stock === null).length;
  return `${supplier} ${stocks.length}가지 받음${uncounted ? `. 안 센 ${uncounted}가지는 재고가 미확인이에요` : ''}`;
}

export function undoneText(lines: Named, stocks: LineStock[]): string {
  const [first] = stocks;
  if (!first || stocks.length > 1) return `${stocks.length}가지 되돌림`;
  return `${nameOf(lines, first)} 되돌림${first.stock === null ? '' : `, 재고 ${countText(first.stock)}개`}`;
}

export function movedText(moved: CartStart['moved']): string {
  const names = moved.slice(0, 2).map((m) => `${m.name} (${m.supplier})`);
  return `거래 중지한 회사 대신 담았어요: ${names.join(', ')}${moved.length > 2 ? ` 외 ${moved.length - 2}가지` : ''}`;
}
