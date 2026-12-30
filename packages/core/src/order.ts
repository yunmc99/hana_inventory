import type { ProductRow, SupplierItemRow } from './api';
import type { Money } from './money';
import type { OrderMailInput } from './order-mail';

export type OrderUnit = 'box' | 'each';

/** What one company asks for one product. */
export interface Offer {
  item: SupplierItemRow;
  /** The cheapest piece. Only when there is another price to compare with. */
  best: boolean;
}

export interface Choice {
  supplierItemId: string;
  /** 0: not today. */
  qty: number;
  unit: OrderUnit;
}

/** A product that is running low and that nobody has ordered yet. */
export interface LowRow extends ProductRow {
  offers: Offer[];
  /** What was picked, or else one box from the cheapest company. null: no company sells it. */
  pick: Choice | null;
  /** The company had none when it was ordered last. */
  lastOut: boolean;
}

export interface ComingLine extends Pick<ProductRow, 'name' | 'size' | 'art' | 'photoId'> {
  lineId: string;
  productId: string;
  perBox: number | null;
  qty: number;
  /** Not here yet. */
  left: number;
  unit: OrderUnit;
  /** When a person counted or raised the stock, if that was after the order went out. The goods may be in there already. */
  countedAt: string | null;
}

/** What became of the stock of one line. null: nobody has counted the product yet, so it stays unknown. */
export interface LineStock {
  lineId: string;
  stock: number | null;
}

export interface ComingOrder {
  orderId: string;
  supplierId: string;
  supplier: string;
  sentAt: string;
  /** By the shop's calendar: 1 is yesterday, however late in the evening. */
  days: number;
  lines: ComingLine[];
}

export interface DashboardData {
  low: LowRow[];
  coming: ComingOrder[];
}

/** out: the company had none. closed: the rest is not coming. */
export type LineState = 'open' | 'done' | 'closed' | 'out';

/** One line of what the shop is about to order from one company. */
export interface CartLine extends Choice, Pick<ProductRow, 'name' | 'size' | 'art' | 'photoId' | 'perBox'> {
  productId: string;
  /** For one box or one piece, the last time. null: unknown, or sold by weight. */
  cost: Money | null;
  costDate: string | null;
}

export interface CartSupplier {
  supplierId: string;
  supplier: string;
  email: string | null;
  minOrder: Money | null;
  shipFee: Money | null;
  lines: CartLine[];
  /** From the last known prices. The invoice decides. */
  total: Money;
  /** Lines that `total` leaves out. */
  unknownPrices: number;
  /** What is missing to the smallest order the company takes. */
  short: Money | null;
}

export interface CartData {
  suppliers: CartSupplier[];
  /** Picked before the product or the company was stopped. */
  dropped: { name: string; why: string }[];
  /** Today's orders, and every one that did not surely go out. */
  orders: OrderNote[];
}

/** Picks that went to another company because theirs was stopped. */
export interface CartStart {
  moved: { name: string; supplier: string }[];
}

/** unsure: the email may have gone out. Only the mailbox can tell. */
export type OrderState = 'sending' | 'sent' | 'failed' | 'unsure';
export type OrderVia = 'email' | 'copy' | 'phone';

export interface OrderNote {
  orderId: string;
  supplierId: string;
  supplier: string;
  state: OrderState;
  via: OrderVia;
  /** What the order itself says. The draft may have changed since. */
  lines: Pick<ComingLine, 'lineId' | 'productId' | 'name' | 'size' | 'art' | 'photoId' | 'qty' | 'unit'>[];
  /** Why it is not sent. */
  message: string | null;
}

/** Everything `orderMail` needs. The greeting and the closing can still be changed for this one email. */
export interface OrderPreview extends OrderMailInput {
  supplier: string;
  to: string | null;
  lines: (OrderMailInput['lines'][number] & Choice)[];
}

export interface OrderResult {
  orderId: string;
  state: OrderState;
  /** Why it is not sent. */
  message?: string;
}

const comparable = (item: SupplierItemRow): Money | null => (item.last?.unit === 'lb' ? null : (item.last?.eachPrice ?? null));

/** Cheapest piece first. What has no price for one piece (unknown, or sold by the pound) comes last, never missing. */
export function rankOffers(items: SupplierItemRow[]): Offer[] {
  const sorted = items
    .filter((item) => !item.stopped)
    .map((item) => ({ item, price: comparable(item) }))
    .sort(
      (a, b) =>
        Number(a.price === null) - Number(b.price === null) ||
        (a.price ?? 0) - (b.price ?? 0) ||
        Number(!a.item.last) - Number(!b.item.last) ||
        (b.item.last?.date ?? '').localeCompare(a.item.last?.date ?? ''),
    );
  const compared = sorted.filter((o) => o.price !== null).length > 1;
  return sorted.map(({ item }, i) => ({ item, best: compared && i === 0 }));
}

/** What one box or one piece cost last time. null: unknown, or sold by weight. */
export function unitCost(item: Pick<SupplierItemRow, 'last' | 'perBox'>, unit: OrderUnit): Money | null {
  const { last, perBox } = item;
  if (!last || last.unit === 'lb') return null;
  if (last.unit === unit) return last.unitPrice;
  if (unit === 'each') return last.eachPrice;
  return perBox && last.unitPrice * perBox;
}

/** What an order comes to by the last known prices, and what is missing to the smallest order the company takes. */
export function sumUp(lines: Pick<CartLine, 'cost' | 'qty'>[], minOrder: Money | null): Pick<CartSupplier, 'total' | 'unknownPrices' | 'short'> {
  const total = lines.reduce((sum, l) => sum + (l.cost ?? 0) * l.qty, 0);
  return { total, unknownPrices: lines.filter((l) => l.cost === null).length, short: minOrder !== null && total < minOrder ? minOrder - total : null };
}
