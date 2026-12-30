import type { Alike } from './alike';
import type { ProductRow } from './api';
import type { AskKind, InvoiceProblem } from './invoice-check';
import type { Money, PriceUnit } from './money';
import type { OrderUnit } from './order';

/** A place on a page, each number between 0 and 1. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Words that stand together on a page. The point is their middle, in pixels of the upright page. */
export interface Word {
  t: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** In radians. A line that sinks to the right is above zero. */
  tilt: number;
  /** 0 to 1. A word that a program wrote into a PDF is 1. */
  sure: number;
}

export type PhotoProblem = 'blurry' | 'dark';

export interface PhotoAdded {
  photoId: string;
  width: number;
  height: number;
  problem: PhotoProblem | null;
  /** Where it is blurry. */
  area: Area | null;
}

export interface PdfAdded {
  pdfId: string;
  pages: number;
  hasText: boolean;
}

export type Unit = 'box' | 'each' | 'lb';

export interface ReadLine {
  page: number;
  kind: 'item' | 'charge';
  code: string | null;
  name: string;
  size: string | null;
  barcode: string | null;
  /** Numbers as they are printed, without signs of money. Null when they could not be read. */
  qty: string | null;
  unit: Unit | null;
  unitPrice: string | null;
  amount: string | null;
  /** Printed, but not sent. */
  out: boolean;
  /** What a person has to look at. */
  unsure: ReadPart[];
  area: Area | null;
}

export type ReadPart = 'code' | 'qty' | 'unit' | 'unitPrice' | 'amount';

/** Where a company prints its prices: `n` sums of money stand in a line, and these are the price and the amount. */
export interface Layout {
  n: number;
  price: number;
  amount: number;
}

export interface ReadPage {
  supplierId: string | null;
  /** The name on the paper, when the company is not one we know. */
  supplier: string | null;
  number: string | null;
  /** YYYY-MM-DD */
  date: string | null;
  pageNo: number | null;
  pageCount: number | null;
  total: string | null;
  /** Every total on the page, the likeliest first. With more pages only all lines together say which one is right. */
  totals?: string[];
  layout: Layout | null;
  lines: ReadLine[];
}

export interface KnownSupplier {
  id: string;
  name: string;
  codes: string[];
  layout: Layout | null;
}

export interface ReadInvoice extends Omit<ReadPage, 'pageNo'> {
  missingPages: number[];
}

export type InvoiceState = 'reading' | 'failed' | 'checking' | 'done';

export interface InvoiceRow {
  id: string;
  state: InvoiceState;
  /** As it is printed, when the company is not one we know. null: not read yet, or not found on the paper. */
  supplier: string | null;
  number: string | null;
  date: string | null;
  total: Money | null;
  pages: number;
  createdAt: string;
  doneAt: string | null;
  /** Lines and questions that still wait for a person. When it is done: the lines that were put off. */
  left: number;
}

export interface InvoicePageView {
  n: number;
  /** null: not read yet. */
  fileId: string | null;
  width: number | null;
  height: number | null;
}

/** ask: something about it has to be decided first. out: the company had none. later: nobody knows yet what it is. */
export type InvoiceLineState = 'check' | 'ask' | 'ok' | 'out' | 'later';

export interface LineView {
  id: string;
  page: number;
  area: Area | null;
  code: string | null;
  /** As it is printed. */
  name: string;
  size: string | null;
  barcode: string | null;
  qty: number | null;
  unit: Unit | null;
  unitPrice: Money | null;
  amount: Money | null;
  /** null: not known yet, or no goods to sell. */
  product: ProductRow | null;
  /** Something the shop uses itself, such as bags. */
  supply: boolean;
  perBox: number | null;
  lbCount: number | null;
  /** What really came, in `unit`. */
  got: number | null;
  state: InvoiceLineState;
}

export interface LikeView {
  product: ProductRow;
  why: Alike['why'];
  sizeDiffers: boolean;
}

export interface AskView {
  kind: AskKind;
  /** null only for `missing`. */
  lineId: string | null;
  /** Only for `missing`: what was ordered and is not on the invoice. */
  order: { lineId: string; product: ProductRow; left: number; unit: OrderUnit; sentAt: string } | null;
  /** Only for `unsure`: what could not be read. */
  parts: ReadPart[];
  /** Only for `unknown`: the products it may be, the likeliest first. */
  like: LikeView[];
  /** What we would say, when we can: how many a box holds, the quantity for `math`, or the only number of `parts` that is missing. */
  suggest: number | null;
  /** The last price for the same unit. */
  last: Money | null;
}

/** uncounted: nobody has counted the product yet. counted: it is in a later count already. received: it came in before its invoice. */
export type NotAdded = 'uncounted' | 'counted' | 'received';

/** What the invoice changed. */
export interface DoneView {
  stock: { productId: string; name: string; add: number; after: number }[];
  /** Only prices that are the last ones now and were others before. `productId` null: something the shop uses itself. */
  prices: { productId: string | null; name: string; unit: PriceUnit; before: Money; after: Money }[];
  notAdded: { productId: string; name: string; count: number; why: NotAdded }[];
  /** What the invoice says and did not come. */
  short: { name: string; qty: number; unit: Unit }[];
  /** What was ordered, is not on the invoice, and is still expected. */
  waiting: { name: string; qty: number; unit: OrderUnit }[];
  /** Lines that still wait for somebody to say what they are. */
  later: number;
}

export interface InvoiceView {
  id: string;
  state: InvoiceState;
  /** Why it could not be read. */
  error: string | null;
  supplier: { id: string; name: string } | null;
  /** The name on the paper, when the company is not one we know. */
  supplierName: string | null;
  number: string | null;
  date: string | null;
  total: Money | null;
  /** What the lines and charges add up to. */
  sum: Money;
  pages: InvoicePageView[];
  missingPages: number[];
  problems: InvoiceProblem[];
  /** One that is already in the stock. `sure`: with the same number. Else its company, day and total are the same, and a person has to look. */
  duplicate: { id: string; doneAt: string; sure: boolean } | null;
  /** The photo `n` seems to show the same page as the photo `like`. */
  twice: { n: number; like: number } | null;
  /** The ids of the products whose last count may have these goods in it, while nobody has said so yet. */
  counted: string[];
  lines: LineView[];
  charges: { id: string; name: string; amount: Money | null }[];
  asks: AskView[];
  leftToCheck: number;
  leftToAsk: number;
  canFinish: boolean;
  /** null: not in the stock. */
  done: DoneView | null;
}

/** What the last invoices know about a barcode that no product has. */
export interface FromInvoice {
  lineId: string;
  name: string;
  size: string | null;
  supplier: string | null;
  eachPrice: Money | null;
  /** Pieces that came. */
  count: number | null;
}
