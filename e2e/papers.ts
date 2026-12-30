import type { Page } from '@playwright/test';
import { invoicePdf, type Made } from '../server/test/fixtures/invoice';

export type Upload = { name: string; mimeType: string; buffer: Buffer };

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true }).filter({ visible: true });
export const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name }).filter({ visible: true });

/** The day `ago` days back, as an American invoice prints it. An invoice of long ago would be asked about. */
export function printed(ago: number): string {
  const day = new Date(Date.now() - ago * 86_400_000);
  return `${day.getUTCMonth() + 1}/${day.getUTCDate()}/${day.getUTCFullYear()}`;
}

export const pdf = (...pages: Made[]): Upload => ({ name: 'invoice.pdf', mimeType: 'application/pdf', buffer: invoicePdf(pages) });
export const photo = (buffer: Buffer): Upload => ({ name: 'page.jpg', mimeType: 'image/jpeg', buffer });

/** Presses the button and gives the browser these files. */
export async function choose(page: Page, name: string, files: Upload[]) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, name).click()]);
  await chooser.setFiles(files);
}
