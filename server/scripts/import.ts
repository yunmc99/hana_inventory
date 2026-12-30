// Loads the supplier table once: npm run import -w server -- private/<file>.xlsx [--dry]
import { resolve } from 'node:path';
import { databaseUrl } from '../src/config';
import { connect } from '../src/db';
import { importWorkbook } from '../src/import/load';
import { readWorkbook } from '../src/import/read-workbook';
import { migrate } from '../src/migrate';

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const file = args.find((a) => !a.startsWith('--'));
if (!file) throw new Error('npm run import -w server -- <file.xlsx> [--dry] 처럼 씁니다.');

const db = connect(databaseUrl());
await migrate(db);
// npm runs this inside server/, but the file name is meant from where the person typed it.
const r = await importWorkbook(db, await readWorkbook(resolve(process.env.INIT_CWD ?? '.', file)), new Date(), dry);
await db.end();

console.log(`${dry ? '[시험 삼아 돌림, 저장하지 않음] ' : ''}${r.rows}줄을 읽었습니다.`);
console.log(`  새 상품 ${r.products}개, 거래처 상품 ${r.items}개, 가격 ${r.prices}개, 이미 있던 줄 ${r.already}개`);
console.log(`  바코드가 같아서 저절로 묶음: ${r.joined}개, 사람이 볼 묶음: ${r.groups}개`);
const list = (title: string, all: string[]) => {
  if (all.length) console.log(`  ${title}: ${all.length}개\n${all.map((x) => `    - ${x}`).join('\n')}`);
};
list('카테고리를 못 정한 상품', r.noCategory);
list('발주단위가 비어서 박스로 본 줄', r.noUnit.map(String));
list('이름이 전혀 다른데 바코드가 같아서 바코드를 안 붙임', r.sharedBarcodes.map((s) => `${s.barcode}: ${s.names.join(' / ')}`));
list('건너뛴 줄', r.skipped.map((s) => `${s.row}줄: ${s.reason}`));
