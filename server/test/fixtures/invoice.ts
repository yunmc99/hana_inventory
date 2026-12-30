import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import { openPdf, pageImage } from '../../src/files/pdf';

/** Made-up invoices, as a PDF with words in it, as a scan, and as photos that went well or badly. */
export interface Made {
  supplier?: string;
  number?: string;
  date?: string;
  page?: [no: number, of: number];
  /** code, shipped, unit, what it is, size, price, amount */
  lines?: string[][];
  /** Lines below the goods, such as ['SUBTOTAL', '99.80']. */
  charges?: [string, string][];
}

export const GANA: Required<Made> = {
  supplier: 'GANA TRADING INC.',
  number: 'GT-20418',
  date: '12/22/2026',
  page: [1, 1],
  lines: [
    ['NS2140', '2', 'CS', 'SHRIMP CHIPS SPICY', '20/75G', '22.00', '44.00'],
    ['NS2155', '3', 'CS', 'CHOCO STICK ORIGINAL', '40/47G', '36.00', '108.00'],
    ['JM0310', '1', 'CS', 'HOT NOODLE BOWL', '16/114G', '19.50', '19.50'],
    ['GR7702', '5', 'EA', 'SESAME OIL ROASTED', '320ML', '6.25', '31.25'],
    ['GR7719', '4', 'CS', 'SOY SAUCE JIN', '15/500ML', '41.80', '167.20'],
    ['PK1008', '1', 'CS', 'SEAWEED SNACK 12P', '12/8/5G', '54.00', '54.00'],
    ['TF2210', '12.35', 'LB', 'BEEF SHORT RIB', '', '3.99', '49.28'],
    ['DR5501', '2', 'CS', 'BARLEY TEA', '24/500ML', '17.76', '35.52'],
  ],
  charges: [
    ['SUBTOTAL', '508.75'],
    ['DELIVERY', '15.00'],
    ['TOTAL', '523.75'],
  ],
};

type Text = { x: number; y: number; t: string; size?: number; right?: boolean };
const COLUMNS = [40, 110, 150, 195, 385, 500, 570];

function texts(made: Made): Text[] {
  const m = { ...GANA, ...made };
  const out: Text[] = [
    { x: 40, y: 50, t: m.supplier, size: 18 },
    { x: 40, y: 70, t: '100 MARKET ST, DENVER CO 80200', size: 9 },
    { x: 570, y: 50, t: 'INVOICE', size: 16, right: true },
    { x: 570, y: 70, t: `Invoice No: ${m.number}`, right: true },
    { x: 570, y: 85, t: `Date: ${m.date}`, right: true },
    { x: 570, y: 100, t: `Page ${m.page[0]} of ${m.page[1]}`, right: true },
  ];
  const line = (y: number, cells: string[]) => cells.forEach((t, i) => t && out.push({ x: COLUMNS[i]!, y, t, right: i > 4 }));
  line(150, ['ITEM', 'QTY', 'UNIT', 'DESCRIPTION', 'PACK', 'PRICE', 'AMOUNT']);
  m.lines.forEach((cells, i) => line(172 + i * 20, cells));
  m.charges.forEach(([name, amount], i) => line(200 + (m.lines.length + i) * 20, ['', '', '', '', name, '', amount]));
  return out;
}

/** The smallest PDF that says it: one content stream a page, in Helvetica or with one picture. */
function pdf(pages: { content: string; picture?: { jpeg: Buffer; width: number; height: number } }[], locked = false): Buffer {
  const objects: Buffer[] = [];
  const add = (body: string | Buffer) => objects.push(Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1'));
  const stream = (dict: string, data: Buffer) => Buffer.concat([Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`), data, Buffer.from('\nendstream')]);
  const first = 4;
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first + i * 3} 0 R`).join(' ')}] >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  pages.forEach(({ content, picture }, i) => {
    const id = first + i * 3;
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${id + 1} 0 R /Resources << /Font << /F 3 0 R >>${picture ? ` /XObject << /P ${id + 2} 0 R >>` : ''} >> >>`);
    add(stream('', Buffer.from(content, 'latin1')));
    add(picture ? stream(`/Type /XObject /Subtype /Image /Width ${picture.width} /Height ${picture.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, picture.jpeg) : 'null');
  });
  if (locked) add(`<< /Filter /Standard /V 1 /R 2 /P -4 /O <${'5a'.repeat(32)}> /U <${'a5'.repeat(32)}> >>`);
  let out = Buffer.from('%PDF-1.4\n');
  const at = objects.map((body, i) => {
    const start = out.length;
    out = Buffer.concat([out, Buffer.from(`${i + 1} 0 obj\n`), body, Buffer.from('\nendobj\n')]);
    return start;
  });
  const lock = locked ? ` /Encrypt ${objects.length} 0 R /ID [<00> <00>]` : '';
  const table = at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('');
  return Buffer.concat([out, Buffer.from(`xref\n0 ${at.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${at.length + 1} /Root 1 0 R${lock} >>\nstartxref\n${out.length}\n%%EOF`)]);
}

const measure = createCanvas(1, 1).getContext('2d');
const width = (t: string, size: number) => {
  measure.font = `${size}px Liberation Sans, Arial, Helvetica, sans-serif`;
  return measure.measureText(t).width;
};

export function invoicePdf(pages: Made[] = [GANA], { locked = false } = {}): Buffer {
  const content = (made: Made) =>
    texts(made)
      .map(({ x, y, t, size = 10, right }) => `BT /F ${size} Tf ${(right ? x - width(t, size) : x).toFixed(2)} ${792 - y} Td (${t.replace(/[()\\]/g, '\\$&')}) Tj ET`)
      .join('\n');
  return pdf(pages.map((made) => ({ content: content(made) })), locked);
}

/** The page as a clean picture, 2,600 pixels wide. */
export async function invoicePicture(made: Made = GANA): Promise<Buffer> {
  const doc = await openPdf(invoicePdf([made]));
  const { image } = await pageImage(doc, 1, 2600);
  return image;
}

export async function scanPdf(made: Made = GANA): Promise<Buffer> {
  const jpeg = await sharp(await invoicePicture(made)).jpeg().toBuffer();
  const { width: w, height: h } = await loadImage(jpeg);
  return pdf([{ content: 'q 612 0 0 792 0 0 cm /P Do Q', picture: { jpeg, width: w, height: h } }]);
}

/** The paper on a dark table, `tilt` degrees askew, taken with the phone turned by `turn`. */
/** The same photo with only its left part, from a quarter down to a half, out of focus. */
export async function smeared(photo: Buffer): Promise<Buffer> {
  const { width: w, height: h } = await sharp(photo).metadata();
  const box = { left: 0, top: Math.round(h / 4), width: Math.round(w / 2), height: Math.round(h / 4) };
  const input = await sharp(photo).extract(box).blur(6).toBuffer();
  return sharp(photo).composite([{ input, left: box.left, top: box.top }]).jpeg().toBuffer();
}

export async function invoicePhoto({ made = GANA, tilt = 0, turn = 0, blur = 0, light = 1 }: { made?: Made; tilt?: number; turn?: number; blur?: number; light?: number } = {}): Promise<Buffer> {
  const paper = await sharp(await invoicePicture(made)).rotate(tilt, { background: '#5b4636' }).toBuffer();
  const table = await sharp(paper).extend({ top: 120, bottom: 160, left: 90, right: 110, background: '#5b4636' }).toBuffer();
  let photo = sharp(table).rotate(turn);
  if (blur) photo = sharp(await photo.toBuffer()).blur(blur);
  return photo.linear(0.72 * light, 8 * light).jpeg({ quality: 90 }).toBuffer();
}

/** Everything on the made-up invoice that must come out letter by letter. */
const MUST = [...GANA.lines.flatMap(([code, , , , , price, amount]) => [code!, price!, amount!]), GANA.number, '523.75'];

/** What of it was not read. */
export function missing(words: { t: string }[]): string[] {
  const all = words.map((w) => w.t).join(' ');
  return MUST.filter((m) => !all.includes(m));
}
