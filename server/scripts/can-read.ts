import sharp from 'sharp';
import { pageReader } from '../src/invoices/ocr/pool';
import { remoteReader } from '../src/invoices/ocr/remote';

// Fails when this computer, or the reading service at READER_URL, cannot read invoice photos. An empty page is enough to know.
const url = process.env.READER_URL;
const reader = url ? remoteReader({ url, atOnce: 1, token: async () => 'not-looked-at' }) : pageReader();
const photo = await sharp({ create: { width: 1600, height: 2000, channels: 3, background: '#eee' } }).jpeg().toBuffer();
const { words } = await reader.photo(photo);
await reader.close();
console.log(`Reads photos (${words.length} words on an empty page).`);
