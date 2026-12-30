import { z } from 'zod';
import { ARTS, type Art } from './category';
import type { FromInvoice } from './invoice';
import type { Money, PriceUnit } from './money';
import type { ComingLine, LineState } from './order';
import { nameKey } from './text';
import { MAX_COUNT } from './units';

/** This many or fewer left means the product is running low. */
export const LOW = 5;

const Name = z.string('이름을 넣어 주세요').trim().min(1, '이름을 넣어 주세요').max(200);
const Count = z.int().min(0).max(MAX_COUNT);
const PerBox = z.int().min(1).max(MAX_COUNT);
const Price = z.int().min(0);

export const ProductInput = z.strictObject({
  name: Name,
  size: z.string().trim().max(100).default(''),
  categoryId: z.uuid().nullable().default(null),
  sub: z.string().default(''),
  price: Price.nullable().default(null),
  perBox: PerBox.nullable().default(null),
  barcode: z.string().trim().min(1).optional(),
  count: Count.optional(),
});
export type ProductInput = z.input<typeof ProductInput>;

export const ProductPatch = z.strictObject({
  name: Name.optional(),
  size: z.string().trim().max(100).optional(),
  categoryId: z.uuid().nullable().optional(),
  sub: z.string().optional(),
  price: Price.nullable().optional(),
  perBox: PerBox.nullable().optional(),
});
export type ProductPatch = z.input<typeof ProductPatch>;

const Ids = z.array(z.uuid()).min(1).max(5000);
/** A category and one of its finer kinds. */
export const Place = z.strictObject({ categoryId: z.uuid().nullable(), sub: z.string().default('') });
export type Place = z.output<typeof Place>;

export const SomeProducts = z.strictObject({ ids: Ids });
export const MoveProducts = z.strictObject({ ids: Ids, ...Place.shape });

/** `stopRest`: those that cannot be deleted are no longer sold. */
export const EraseProducts = z.strictObject({ ids: Ids, stopRest: z.boolean() });

/** In how many orders and invoices a product is. */
export interface ProductRecords {
  id: string;
  orders: number;
  invoices: number;
}

/** `n` were really changed. `undo` puts them back, and is null when there is nothing to put back. */
export interface TidyResult {
  n: number;
  undo: string | null;
}

export const CategoryInput = z.strictObject({ name: Name, art: z.enum(ARTS) });
export type CategoryInput = z.input<typeof CategoryInput>;

const Sub = z.string().trim().max(30).refine((name) => !!nameKey(name), '종류 이름을 넣어 주세요');
export const CategoryPatch = z
  .strictObject({
    ...CategoryInput.partial().shape,
    /** All its finer kinds in their order. `was` is the name one has now. What is not in here is taken out. */
    subs: z
      .array(z.strictObject({ name: Sub, was: z.string().optional() }))
      .max(50)
      .refine((all) => new Set(all.map((s) => nameKey(s.name))).size === all.length, '같은 종류가 두 개 있어요')
      .optional(),
    /** The finer kinds that the person was shown. Goes with `subs`, so one that somebody added since is not lost. */
    seen: z.array(z.string()).optional(),
  })
  .refine((patch) => !patch.subs === !patch.seen);
export type CategoryPatch = z.input<typeof CategoryPatch>;

/** `to` is where its products go first. */
export const EraseCategory = z.strictObject({ to: Place.optional() });

export interface Category {
  /** `none` for the products that have no category. */
  id: string;
  name: string;
  art: Art;
  subs: string[];
  /** How many products are sold in each of them. Those with none are left out. */
  counts: Record<string, number>;
  total: number;
  low: number;
}

export interface ProductRow {
  id: string;
  name: string;
  size: string;
  art: Art;
  photoId: string | null;
  categoryId: string | null;
  sub: string;
  /** null: nobody has counted it yet. */
  stock: number | null;
  perBox: number | null;
  stoppedAt: string | null;
}

export interface SupplierItemRow {
  id: string;
  supplierId: string;
  supplier: string;
  code: string | null;
  name: string;
  size: string;
  perBox: number | null;
  /** The shop does not buy from this company any more. */
  stopped: boolean;
  last: { unit: PriceUnit; unitPrice: Money; eachPrice: Money | null; date: string | null } | null;
}

export interface HistoryRow {
  /** null: nobody knows the day. */
  date: string | null;
  supplier: string;
  qtyText: string;
  eachPrice: Money | null;
  kind: 'order' | 'invoice' | 'import';
  /** Only for an order: how far it got. */
  order: (Pick<ComingLine, 'lineId' | 'left' | 'unit' | 'perBox' | 'countedAt'> & { state: LineState }) | null;
  refId: string | null;
}

export interface ProductDetail extends ProductRow {
  /** When someone last looked at the shelf and counted. */
  countedAt: string | null;
  price: Money | null;
  barcodes: string[];
  items: SupplierItemRow[];
  history: HistoryRow[];
}

export type ScanResult = { product: ProductDetail } | { product: null; key: string; suggest: ProductRow | null; fromInvoice: FromInvoice | null };

/** Products that may all be the same one. A person decides. */
export interface MergeGroup {
  id: string;
  name: string;
  size: string;
  art: Art;
  rows: { productId: string; supplier: string; name: string; size: string; stock: number | null; differs: boolean }[];
}

/** What is left of the first days: counting everything once and joining what is the same. */
export interface SetupCount {
  total: number;
  done: number;
  /** Groups that still wait for an answer. */
  groups: number;
  /** Only those with products nobody has counted. */
  categories: { id: string; name: string; art: Art; left: number }[];
}

export interface StoreSettings {
  name: string;
  /** Suppliers answer here, and it is the login. */
  email: string;
  greeting: string;
  closing: string;
}

export interface StockResult {
  before: number | null;
  after: number | null;
  delta: number;
  /** True when the change would have gone below 0 and stopped there. */
  clipped: boolean;
  movementId: number | null;
}

export interface Settings {
  name: string;
  email: string;
  greeting: string;
  closing: string;
}
