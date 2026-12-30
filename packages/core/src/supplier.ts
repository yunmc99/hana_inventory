import type { SupplierItemRow } from './api';
import type { Art } from './category';
import type { Money, PriceUnit } from './money';
import type { LineState } from './order';

/** What the page of a company starts from, and what a person can change. */
export interface SupplierInput {
  name: string;
  email: string | null;
  emailLang: 'ko' | 'en';
  phone: string | null;
  minOrder: Money | null;
  shipFee: Money | null;
  memo: string;
}

/** The one thing worth knowing about a company at a glance. A null date: nothing has come from it yet. */
export type SupplierNote = { kind: 'no_email' } | { kind: 'coming'; count: number } | { kind: 'last'; date: string | null };

/** What stands on a shelf: enough to draw a product. */
export interface Picture {
  id: string;
  art: Art;
  photoId: string | null;
}

export interface SupplierRow {
  id: string;
  name: string;
  stopped: boolean;
  note: SupplierNote;
  /** Up to three products it sells, the latest first. */
  pictures: Picture[];
}

export interface BoughtRow {
  itemId: string;
  /** null: a row of the supplier's table that is no product, such as bags for the counter. */
  productId: string | null;
  name: string;
  art: Art;
  photoId: string | null;
  /** As the invoice prints it. */
  itemName: string;
  code: string | null;
  perBox: number | null;
  last: SupplierItemRow['last'];
}

export interface PastDeal {
  /** null: nobody knows the day. */
  date: string | null;
  kind: 'order' | 'invoice' | 'import';
  refId: string | null;
  /** An order of which something is still on its way. */
  coming: boolean;
  lines: (Picture & { name: string; qtyText: string; eachPrice: Money | null; state: LineState | null })[];
}

export interface SupplierDetail extends SupplierRow, SupplierInput {
  bought: BoughtRow[];
  past: PastDeal[];
}

export interface StopPreview {
  /** Products that only this company sells, and the name of one. */
  onlyHere: number;
  first: string | null;
  coming: number;
}

export interface PriceInput {
  unit: PriceUnit;
  price: Money;
  perBox: number | null;
}

/** `perBox` is what it was before, for taking the new price back. */
export interface PriceResult {
  priceId: string;
  perBox: number | null;
}
