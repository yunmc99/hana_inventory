import { type KnownSupplier, type ReadPage, readPage } from '@hana/core';
import { type PageReader, pageReader } from './ocr/pool';

export interface InvoicePage {
  page: ReadPage;
  /** The page, upright, for people to look at. */
  image: Buffer;
  width: number;
  height: number;
}

export interface InvoiceReader extends Pick<PageReader, 'atOnce' | 'close'> {
  photo(photo: Buffer, suppliers: KnownSupplier[]): Promise<InvoicePage>;
  /** Pages count from 1. */
  pdfPage(pdf: Buffer, page: number, suppliers: KnownSupplier[]): Promise<InvoicePage>;
}

/** Reads invoices on this computer, unless other ones of ours do it (ocr/remote.ts). No page of them goes to another company, and nobody sends a bill. */
export function invoiceReader(pages: PageReader = pageReader()): InvoiceReader {
  const read = async (found: ReturnType<PageReader['photo']>, suppliers: KnownSupplier[]): Promise<InvoicePage> => {
    const { words, width, height, image } = await found;
    return { page: readPage(words, { width, height }, suppliers), image, width, height };
  };
  return {
    atOnce: pages.atOnce,
    photo: (photo, suppliers) => read(pages.photo(photo), suppliers),
    pdfPage: (pdf, page, suppliers) => read(pages.pdfPage(pdf, page), suppliers),
    close: () => pages.close(),
  };
}
