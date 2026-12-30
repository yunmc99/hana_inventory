import sharp from 'sharp';
import { pageReader } from '../src/invoices/ocr/pool';

// Fails when this computer cannot read invoice photos. An empty page is enough to know.
const reader = pageReader();
const photo = await sharp({ create: { width: 1600, height: 2000, channels: 3, background: '#eee' } }).jpeg().toBuffer();
const { words } = await reader.photo(photo);
await reader.close();
console.log(`Reads photos (${words.length} words on an empty page).`);
