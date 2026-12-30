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
