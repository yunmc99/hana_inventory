// Measures how well invoices are read: npm run read-test -w server -- private/invoices private/answers.csv [--lines]
// The answers are lines of "file,code,qty,price,amount". A file without answers is read too, and its lines are shown.
// It reads with the goods and companies of the shop's own database, and saves nothing there.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { formatMoney, type Money } from '@hana/core';
import { databaseUrl, timeZone } from '../src/config';
import { connect } from '../src/db';
import { invoiceReader } from '../src/invoices/reader';
import { answersOf, type Line, score, tryInvoice } from './read-score';

const args = process.argv.slice(2);
const [folder, table] = args.filter((a) => !a.startsWith('--')).map((a) => resolve(process.env.INIT_CWD ?? '.', a));
if (!folder || !table) throw new Error('npm run read-test -w server -- <invoice 폴더> <정답표.csv> [--lines] 처럼 씁니다.');

const answers = answersOf(readFileSync(table, 'utf8'));
const files = readdirSync(folder).filter((name) => /\.(jpe?g|png|heic|pdf)$/i.test(name)).sort();
const gone = [...new Set(answers.map((a) => a.file))].filter((name) => !files.includes(name));
if (gone.length) throw new Error(`폴더에 없는 파일이 정답표에 있습니다: ${gone.join(', ')}`);

const shop = { db: connect(databaseUrl()), reader: invoiceReader(), now: () => new Date(), timeZone: timeZone() };
const money = (m: Money | null) => (m === null ? '?' : formatMoney(m));
const show = (l: Line) => console.log(`    ${[l.code ?? '?', l.qty ?? '?', money(l.unitPrice), money(l.amount), l.out && '품절', l.asks.length && `묻기: ${[...l.asks, ...l.unread].join(' ')}`].filter(Boolean).join('  ')}`);
const sum = { pages: 0, seconds: 0, lines: 0, right: 0, unread: 0, other: 0, wrong: 0 };

for (const name of files) {
  const from = performance.now();
  const { lines, pages, ...head } = await tryInvoice(shop, readFileSync(join(folder, name)));
  const seconds = (performance.now() - from) / 1000;
  sum.pages += pages;
  sum.seconds += seconds;
  const missed = (['supplier', 'number', 'date'] as const).filter((part) => !head[part]);
  const about = `${pages}장 ${seconds.toFixed(1)}초${missed.length ? `, 못 찾은 것: ${missed.join(' ')}` : ''}${head.total ? '' : ', 총액이 없거나 줄의 합과 다름'}`;
  const mine = answers.filter((a) => a.file === name);
  if (!mine.length) {
    console.log(`${name}: 정답 없음, ${lines.length}줄, ${about}`);
    lines.forEach(show);
    continue;
  }
  const { wrong, ...counts } = score(lines, mine);
  console.log(`${name}: ${counts.lines}줄 중 맞음 ${counts.right}, 못 읽어서 물음 ${counts.unread}, 몰라서 물음 ${counts.other}, 말없이 틀림 ${wrong.length}${wrong.length ? ` (${wrong.join(', ')})` : ''}, ${about}`);
  if (args.includes('--lines')) lines.forEach(show);
  for (const key of ['lines', 'right', 'unread', 'other'] as const) sum[key] += counts[key];
  sum.wrong += wrong.length;
}
await shop.reader.close();
await shop.db.end();

const share = (n: number) => `${n}줄 (${((100 * n) / (sum.lines || 1)).toFixed(1)}%)`;
console.log(`\n정답이 있는 ${sum.lines}줄`);
console.log(`  맞은 줄: ${share(sum.right)}`);
console.log(`  못 읽어서 물어본 줄: ${share(sum.unread)}`);
console.log(`  앱이 모르는 상품이거나 무상이라 물어본 줄: ${share(sum.other)}`);
console.log(`  틀렸는데 안 물어본 줄: ${share(sum.wrong)}`);
console.log(`  장당 시간: ${(sum.seconds / (sum.pages || 1)).toFixed(1)}초 (${sum.pages}장)`);
if (sum.wrong) process.exitCode = 1;
